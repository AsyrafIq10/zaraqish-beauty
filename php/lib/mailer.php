<?php
// Email notification helper (Rubric LU7 & 8: send system notification to email).
// Protected inside php/lib/ (.htaccess denies direct HTTP access).
declare(strict_types=1);

// Configure your SMTP credentials here (e.g., Gmail App Password, Brevo, or hosting SMTP).
// SMTP settings: the real login lives in mail_config.php (not committed).
// Copy mail_config.example.php to mail_config.php and fill it in. Without it, emails are only logged.
if (is_file(__DIR__ . '/mail_config.php')) {
    require __DIR__ . '/mail_config.php';
}
defined('SMTP_HOST')      || define('SMTP_HOST', 'smtp.gmail.com');
defined('SMTP_PORT')      || define('SMTP_PORT', 587);
defined('SMTP_SECURE')    || define('SMTP_SECURE', 'tls'); // 'tls' (587), 'ssl' (465) or ''
defined('SMTP_USER')      || define('SMTP_USER', '');
defined('SMTP_PASS')      || define('SMTP_PASS', '');
defined('MAIL_FROM')      || define('MAIL_FROM', 'noreply@zaraqishbeauty.com');
defined('MAIL_FROM_NAME') || define('MAIL_FROM_NAME', 'Zaraqish Beauty Spa');

/**
 * Sends a plain-text notification email via SMTP (if configured) or PHP mail(),
 * and records an audit entry in php/lib/email_log.txt.
 *
 * @return array{sent: bool, mode: string, detail: string}
 */
function send_notification_email(string $toEmail, string $toName, string $subject, string $body): array
{
    $toEmail = trim($toEmail);
    if ($toEmail === '' || filter_var($toEmail, FILTER_VALIDATE_EMAIL) === false) {
        return ['sent' => false, 'mode' => 'skipped', 'detail' => 'Invalid recipient email'];
    }

    $cleanSubject = preg_replace('/[\r\n]+/', ' ', trim($subject));
    $cleanName    = preg_replace('/[\r\n"<>]+/', '', trim($toName));
    $fromEmail    = SMTP_USER !== '' && filter_var(SMTP_USER, FILTER_VALIDATE_EMAIL) ? SMTP_USER : MAIL_FROM;

    $sent   = false;
    $mode   = 'logged';
    $detail = 'SMTP credentials not set; logged locally.';

    if (SMTP_USER !== '' && SMTP_PASS !== '') {
        $mode = 'smtp';
        [$sent, $detail] = smtp_send_plain($toEmail, $cleanName, $fromEmail, MAIL_FROM_NAME, $cleanSubject, $body);
    } elseif (function_exists('mail')) {
        $mode = 'mail';
        $headers = [
            'From: ' . MAIL_FROM_NAME . ' <' . $fromEmail . '>',
            'Reply-To: ' . $fromEmail,
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
        ];
        $sent = @mail($toEmail, $cleanSubject, $body, implode("\r\n", $headers));
        $detail = $sent ? 'Dispatched via PHP mail()' : 'PHP mail() unavailable on local server; logged locally.';
    }

    // Always append a safe log record (without secrets) for demo verification
    $logLine = sprintf(
        "[%s] [%s] [%s] To: %s | Subject: %s | %s\n",
        date('Y-m-d H:i:s'),
        $sent ? 'SENT' : 'QUEUED/LOGGED',
        strtoupper($mode),
        $toEmail,
        $cleanSubject,
        $detail
    );
    @file_put_contents(__DIR__ . '/email_log.txt', $logLine, FILE_APPEND | LOCK_EX);

    return ['sent' => $sent, 'mode' => $mode, 'detail' => $detail];
}

/**
 * Minimal zero-dependency SMTP client supporting STARTTLS (587) and SSL (465).
 *
 * @return array{0: bool, 1: string}
 */
function smtp_send_plain(
    string $toEmail,
    string $toName,
    string $fromEmail,  
    string $fromName,
    string $subject,
    string $body
): array {
    $transport = (SMTP_SECURE === 'ssl' ? 'ssl://' : 'tcp://') . SMTP_HOST . ':' . SMTP_PORT;
    $ctx = stream_context_create([
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'allow_self_signed' => false],
    ]);
    $sock = @stream_socket_client($transport, $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $ctx);
    if (!$sock) {
        return [false, "SMTP connect failed ($errno): $errstr"];
    }
    stream_set_timeout($sock, 10);

    $read = static function () use ($sock): string {
        $out = '';
        while (($line = fgets($sock, 515)) !== false) {
            $out .= $line;
            if (isset($line[3]) && $line[3] === ' ') {
                break;
            }
        }
        return $out;
    };
    $cmd = static function (string $command, array $expect) use ($sock, $read): array {
        fwrite($sock, $command . "\r\n");
        $resp = $read();
        $code = (int) substr($resp, 0, 3);
        return [in_array($code, $expect, true), trim($resp)];
    };

    $greeting = $read();
    if ((int) substr($greeting, 0, 3) !== 220) {
        fclose($sock);
        return [false, 'Unexpected SMTP greeting: ' . trim($greeting)];
    }

    [$ok, $resp] = $cmd('EHLO localhost', [250]);
    if (!$ok) {
        fclose($sock);
        return [false, 'EHLO failed: ' . $resp];
    }

    if (SMTP_SECURE === 'tls') {
        [$ok, $resp] = $cmd('STARTTLS', [220]);
        if (!$ok || !@stream_socket_enable_crypto($sock, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
            fclose($sock);
            return [false, 'STARTTLS failed: ' . $resp];
        }
        [$ok, $resp] = $cmd('EHLO localhost', [250]);
        if (!$ok) {
            fclose($sock);
            return [false, 'Post-TLS EHLO failed: ' . $resp];
        }
    }

    [$ok, $resp] = $cmd('AUTH LOGIN', [334]);
    if (!$ok) {
        fclose($sock);
        return [false, 'AUTH LOGIN rejected: ' . $resp];
    }
    [$ok, $resp] = $cmd(base64_encode(SMTP_USER), [334]);
    if (!$ok) {
        fclose($sock);
        return [false, 'SMTP username rejected: ' . $resp];
    }
    [$ok, $resp] = $cmd(base64_encode(SMTP_PASS), [235]);
    if (!$ok) {
        fclose($sock);
        return [false, 'SMTP password rejected: ' . $resp];
    }

    [$ok, $resp] = $cmd('MAIL FROM:<' . $fromEmail . '>', [250]);
    if (!$ok) {
        fclose($sock);
        return [false, 'MAIL FROM failed: ' . $resp];
    }
    [$ok, $resp] = $cmd('RCPT TO:<' . $toEmail . '>', [250, 251]);
    if (!$ok) {
        fclose($sock);
        return [false, 'RCPT TO failed: ' . $resp];
    }
    [$ok, $resp] = $cmd('DATA', [354]);
    if (!$ok) {
        fclose($sock);
        return [false, 'DATA failed: ' . $resp];
    }

    $toHeader = $toName !== '' ? '"' . $toName . '" <' . $toEmail . '>' : $toEmail;
    $msg  = "Date: " . date('r') . "\r\n";
    $msg .= 'From: "' . $fromName . '" <' . $fromEmail . ">\r\n";
    $msg .= "To: $toHeader\r\n";
    $msg .= "Subject: =?UTF-8?B?" . base64_encode($subject) . "?=\r\n";
    $msg .= "MIME-Version: 1.0\r\n";
    $msg .= "Content-Type: text/plain; charset=UTF-8\r\n";
    $msg .= "Content-Transfer-Encoding: 8bit\r\n\r\n";
    // Dot-stuff lines starting with a period per RFC 5321
    $safeBody = preg_replace('/^\./m', '..', str_replace(["\r\n", "\r"], "\n", $body));
    $msg .= str_replace("\n", "\r\n", $safeBody) . "\r\n.";

    [$ok, $resp] = $cmd($msg, [250]);
    $cmd('QUIT', [221]);
    fclose($sock);

    return [$ok, $ok ? 'Sent via SMTP' : 'Message body rejected: ' . $resp];
}

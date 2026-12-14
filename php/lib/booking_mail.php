<?php
// Booking emails: order received (with the payment receipt), confirmed, declined.
// Built on the server from the stored order, so a browser can never change what an email says.
declare(strict_types=1);
require_once __DIR__ . '/mailer.php';

function mail_money(float $n): string
{
    return 'RM' . number_format($n, 2);
}

function mail_time(int $minutes): string
{
    return date('g:ia', mktime(intdiv($minutes, 60), $minutes % 60));
}

// The treatments of an order as plain-text lines.
function mail_lines(array $o): string
{
    $out = '';
    foreach ($o['items'] as $i => $l) {
        $out .= ($i + 1) . '. ' . $l['service'] . "\n"
            . '   ' . $l['date'] . ' at ' . mail_time($l['start']) . ' (' . $l['minutes'] . ' min)'
            . ' | ' . mail_money($l['price']) . ' x ' . $l['qty'] . ' = ' . mail_money($l['subtotal']) . "\n";
    }
    return $out;
}

// $o is an order from order_public(). $event: 'submitted' | 'confirmed' | 'declined'.
function send_order_email(array $o, string $event): void
{
    $name = $o['name'];
    $ref  = $o['ref'];
    $address = "Sublot 12, 2nd Floor, Petronas Jalan Matang, Petra Jaya, 93050 Kuching, Sarawak";

    if ($event === 'confirmed') {
        $subject = "Booking Confirmed ({$ref}) - Zaraqish Beauty Spa";
        $body = "Hi {$name},\n\n"
            . "Good news! Your booking at Zaraqish Beauty Spa has been CONFIRMED.\n\n"
            . "Reference: {$ref}\n\n" . mail_lines($o) . "\n"
            . "Balance to pay at the shop: " . mail_money($o['balance']) . "\n\n"
            . "Please arrive 10 minutes before your scheduled time.\nAddress: {$address}\n\n"
            . "See you soon,\nZaraqish Beauty Spa Team";
    } elseif ($event === 'declined') {
        $subject = "Booking Update ({$ref}) - Zaraqish Beauty Spa";
        $body = "Hi {$name},\n\n"
            . "We regret to inform you that your booking ({$ref}) was DECLINED.\n"
            . ($o['reason'] !== '' ? "Reason: {$o['reason']}\n" : '')
            . "\n" . mail_lines($o) . "\n"
            . ($o['refund'] === 'Refund due' ? "Your deposit of " . mail_money($o['deposit']) . " will be refunded.\n" : '')
            . "For help or to rebook, WhatsApp us at 016-882 2238.\n\n"
            . "Regards,\nZaraqish Beauty Spa Team";
    } else {
        $subject = "Payment Receipt ({$ref}) - Zaraqish Beauty Spa";
        $body = "Hi {$name},\n\n"
            . "Thank you! We have received your booking. This is your payment receipt.\n\n"
            . "RECEIPT {$ref}\n"
            . "Date: " . $o['paidAt'] . "\n"
            . "Payment: " . $o['methodText'] . " (" . $o['payStatus'] . ")\n\n"
            . mail_lines($o) . "\n"
            . "Total:               " . mail_money($o['total']) . "\n"
            . "Deposit paid (40%):  " . mail_money($o['deposit']) . "\n"
            . "Balance at the shop: " . mail_money($o['balance']) . "\n\n"
            . "Booking status: Pending. We will email you again once the shop confirms your time.\n"
            . "You can view or print this receipt any time under My Booking on our website.\n\n"
            . "Zaraqish Beauty Spa & Aesthetic Centre\n{$address}\n";
    }
    send_notification_email($o['email'], $name, $subject, $body);
}

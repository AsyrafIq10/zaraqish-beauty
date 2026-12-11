<?php
// Creates an admin account. Command line only:  C:\xampp\php\php.exe php\create_admin.php
// (database/zaraqish_db.sql seeds no admin, because password_hash() output must come from PHP.)
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Run this from the command line.');
}
require __DIR__ . '/db.php';
require __DIR__ . '/lib/validate.php';

function ask(string $label): string
{
    echo $label;
    $line = fgets(STDIN);
    // PowerShell pipes can start the input with a UTF-8 byte order mark.
    return $line === false ? '' : rtrim(preg_replace('/^\xEF\xBB\xBF/', '', $line), "\r\n");
}

$email = strtolower(trim(ask('Email: ')));
$name = clean_name(ask('Full name: '));
echo "Password (6-8 characters, 1 uppercase, 1 number, 1 special character; it will show as you type)\n";
$pass = ask('Password: ');

$error = email_error($email) ?? name_error($name) ?? password_error($pass);
if ($error !== null) {
    fwrite(STDERR, $error . "\n");
    exit(1);
}

$hash = password_hash($pass, PASSWORD_DEFAULT);
try {
    $stmt = $conn->prepare("INSERT INTO users (full_name, email, password_hash, role, consent_at) VALUES (?, ?, ?, 'admin', NOW())");
    $stmt->bind_param('sss', $name, $email, $hash);
    $stmt->execute();
} catch (mysqli_sql_exception $e) {
    fwrite(STDERR, ($e->getCode() === 1062 ? 'That email is already registered.' : $e->getMessage()) . "\n");
    exit(1);
}
echo "Admin account created for $email.\n";

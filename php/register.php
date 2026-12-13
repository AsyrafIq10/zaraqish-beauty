<?php
// POST {name, email, phone, notes, password, agree} -> creates a customer, logs them in, and sends welcome email.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';
require __DIR__ . '/lib/mailer.php';

$in = read_json_post();
[$error, $d] = validate_registration($in);
if ($error !== null) {
    send_json(422, ['error' => $error]);
}

$hash = password_hash($d['password'], PASSWORD_DEFAULT);
$notes = $d['notes'] === '' ? null : $d['notes'];
try {
    $stmt = $conn->prepare(
        "INSERT INTO users (full_name, email, phone, password_hash, role, notes, consent_at)
         VALUES (?, ?, ?, ?, 'customer', ?, NOW())"
    );
    $stmt->bind_param('sssss', $d['name'], $d['email'], $d['phone'], $hash, $notes);
    $stmt->execute();
} catch (mysqli_sql_exception $e) {
    if ($e->getCode() === 1062) {
        send_json(409, ['error' => 'That email is already registered. Log in instead.']);
    }
    error_log($e->getMessage());
    send_json(500, ['error' => 'Your account could not be created. Please try again.']);
}

$id = (int) $conn->insert_id;
$csrf = start_user_session($id, 'customer');

$emailBody = "Hi {$d['name']},\n\n"
    . "Welcome to Zaraqish Beauty Spa & Aesthetic Centre!\n"
    . "Your customer account has been created using {$d['email']}.\n\n"
    . "You can now book facials, skin enhancement, body contouring and waxing sessions online.\n"
    . "Opening hours: Daily, 10:00am - 7:00pm\n"
    . "Location: Sublot 12, 2nd Floor, Petronas Jalan Matang, Petra Jaya, 93050 Kuching, Sarawak\n\n"
    . "Thank you,\nZaraqish Beauty Spa Team";
$mailResult = send_notification_email($d['email'], $d['name'], 'Welcome to Zaraqish Beauty Spa', $emailBody);

send_json(201, [
    'user' => current_user($conn),
    'csrf' => $csrf,
    'email_sent' => $mailResult['sent'],
]);

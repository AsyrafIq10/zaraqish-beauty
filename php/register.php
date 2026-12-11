<?php
// POST {name, email, phone, notes, password, agree} -> creates a customer and logs them in.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';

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
send_json(201, ['user' => current_user($conn), 'csrf' => $csrf]);

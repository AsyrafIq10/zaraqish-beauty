<?php
// POST {current, password} -> changes the signed-in user's password.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';

$in = read_json_post();
$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}

$current = is_string($in['current'] ?? null) ? $in['current'] : '';
$new     = is_string($in['password'] ?? null) ? $in['password'] : '';
$id = $me['id'];

// 1. The current password must be right
$stmt = $conn->prepare('SELECT password_hash FROM users WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
if (!$row || !password_verify($current, $row['password_hash'])) {
    send_json(422, ['error' => 'Current password is wrong.']);
}

// 2. The new password must follow the same rules as registration, and be different
$error = password_error($new);
if ($error === null && $new === $current) {
    $error = 'Choose a password different from the current one.';
}
if ($error !== null) {
    send_json(422, ['error' => $error]);
}

// 3. Save it as a hash, never as plain text
$hash = password_hash($new, PASSWORD_DEFAULT);
$stmt = $conn->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
$stmt->bind_param('si', $hash, $id);
$stmt->execute();

// A new session ID after a password change (and a new CSRF token for the page)
$csrf = start_user_session($id, $me['role']);
send_json(200, ['ok' => true, 'csrf' => $csrf]);

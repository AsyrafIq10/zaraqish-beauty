<?php
// POST {email, password} -> logs in. 5 wrong passwords in a row lock the account for 15 minutes (NFR-10).
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
// Checked when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = '$2y$12$G6YQ0OXxoOKxSyrUxRw7BuntOAGhwhCkLMmF6xFkFVE6SHtefBC5y';

$in = read_json_post();
$email = is_string($in['email'] ?? null) ? strtolower(trim($in['email'])) : '';
$pass = is_string($in['password'] ?? null) ? $in['password'] : '';
if ($email === '' || $pass === '') {
    send_json(422, ['error' => 'Enter your email and password.']);
}

$locked = fn(int $seconds) => send_json(423, ['error' =>
    'This account is locked after too many failed logins. Try again in ' .
    ($m = max(1, (int) ceil($seconds / 60))) . ' minute' . ($m === 1 ? '' : 's') . '.']);
$wrong = fn() => send_json(401, ['error' => 'Wrong email or password.']);

// Times come from the database (NOW()) so PHP and MariaDB time zones cannot disagree.
// FOR UPDATE keeps two logins at the same moment from losing a failed attempt.
$conn->begin_transaction();
$stmt = $conn->prepare(
    'SELECT id, password_hash, role, failed_logins,
            GREATEST(TIMESTAMPDIFF(SECOND, NOW(), locked_until), 0) AS lock_left
     FROM users WHERE email = ? FOR UPDATE'
);
$stmt->bind_param('s', $email);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();

if (!$user) {
    $conn->commit();
    password_verify($pass, DUMMY_HASH);
    $wrong();
}
$id = (int) $user['id'];
if ((int) $user['lock_left'] > 0) {
    $conn->commit();
    $locked((int) $user['lock_left']);
}

if (!password_verify($pass, $user['password_hash'])) {
    $fails = (int) $user['failed_logins'] + 1;
    if ($fails >= MAX_FAILS) {
        $stmt = $conn->prepare('UPDATE users SET failed_logins = 0, locked_until = NOW() + INTERVAL ' . LOCK_MINUTES . ' MINUTE WHERE id = ?');
        $stmt->bind_param('i', $id);
        $stmt->execute();
        $conn->commit();
        $locked(LOCK_MINUTES * 60);
    }
    $stmt = $conn->prepare('UPDATE users SET failed_logins = ? WHERE id = ?');
    $stmt->bind_param('ii', $fails, $id);
    $stmt->execute();
    $conn->commit();
    $wrong();
}

$newHash = password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT) ? password_hash($pass, PASSWORD_DEFAULT) : $user['password_hash'];
$stmt = $conn->prepare('UPDATE users SET failed_logins = 0, locked_until = NULL, password_hash = ? WHERE id = ?');
$stmt->bind_param('si', $newHash, $id);
$stmt->execute();
$conn->commit();

$csrf = start_user_session($id, $user['role']);
send_json(200, ['user' => current_user($conn), 'csrf' => $csrf]);

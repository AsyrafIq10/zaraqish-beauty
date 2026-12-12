<?php
// Admin only.
// GET  -> {users: [...]}  every account (never the password hashes)
// POST {action: "update", id, name, phone, notes, password} -> edits one user (password optional)
// POST {action: "delete", id}                               -> deletes one user (not yourself)
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';

// 1. Only a logged-in admin may use this file
$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}
if ($me['role'] !== 'admin') {
    send_json(403, ['error' => 'Only the admin can manage users.']);
}

// 2. GET: send the list of users
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $result = $conn->query('SELECT id, full_name, email, phone, notes, role FROM users ORDER BY role, full_name');
    $users = [];
    while ($row = $result->fetch_assoc()) {
        $users[] = user_public($row);
    }
    send_json(200, ['users' => $users]);
}

// 3. POST: change one user. read_json_post() also checks the CSRF token.
$in = read_json_post();
$action = $in['action'] ?? '';
$id = (int) ($in['id'] ?? 0);

$stmt = $conn->prepare('SELECT id, role FROM users WHERE id = ?');
$stmt->bind_param('i', $id);
$stmt->execute();
$target = $stmt->get_result()->fetch_assoc();
if (!$target) {
    send_json(404, ['error' => 'That user no longer exists.']);
}

// 3a. Delete
if ($action === 'delete') {
    if ($id === $me['id']) {
        send_json(422, ['error' => 'You cannot delete the account you are signed in with.']);
    }
    try {
        $stmt = $conn->prepare('DELETE FROM users WHERE id = ?');
        $stmt->bind_param('i', $id);
        $stmt->execute();
    } catch (mysqli_sql_exception $e) {
        if ($e->getCode() === 1451) { // still linked to appointments or payments in the database
            send_json(409, ['error' => 'This user has bookings in the database, so they cannot be deleted.']);
        }
        error_log($e->getMessage());
        send_json(500, ['error' => 'The user could not be deleted. Please try again.']);
    }
    send_json(200, ['ok' => true]);
}

// 3b. Update
if ($action === 'update') {
    $str = fn(string $k): string => is_string($in[$k] ?? null) ? $in[$k] : '';
    $name     = clean_name($str('name'));
    $phone    = trim($str('phone'));
    $notes    = trim($str('notes'));
    $password = $str('password');

    // Customers need a phone (for bookings); admins may leave it empty.
    $phoneError = ($phone === '' && $target['role'] === 'admin') ? null : phone_error($phone);
    $error = name_error($name)
        ?? $phoneError
        ?? (mb_strlen($notes) > 300 ? 'Notes can be at most 300 characters.' : null)
        ?? ($password === '' ? null : password_error($password));
    if ($error !== null) {
        send_json(422, ['error' => $error]);
    }

    $phone = $phone === '' ? null : phone_digits($phone);
    $notes = $notes === '' ? null : $notes;
    $stmt = $conn->prepare('UPDATE users SET full_name = ?, phone = ?, notes = ? WHERE id = ?');
    $stmt->bind_param('sssi', $name, $phone, $notes, $id);
    $stmt->execute();

    // New password: save the hash, and unlock the account in case it was locked
    if ($password !== '') {
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $conn->prepare('UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?');
        $stmt->bind_param('si', $hash, $id);
        $stmt->execute();
    }
    send_json(200, ['ok' => true]);
}

send_json(400, ['error' => 'Unknown action.']);
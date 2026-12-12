<?php
// POST {name, phone, notes} -> updates the signed-in user's own details. Returns the updated user.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';

$in = read_json_post();
$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}

// Read the fields (anything that is not text counts as empty)
$str = fn(string $k): string => is_string($in[$k] ?? null) ? $in[$k] : '';
$name  = clean_name($str('name'));
$phone = trim($str('phone'));
$notes = trim($str('notes'));

// Same rules as registration (php/lib/validate.php)
$error = name_error($name)
    ?? phone_error($phone)
    ?? (mb_strlen($notes) > 300 ? 'Notes can be at most 300 characters.' : null);
if ($error !== null) {
    send_json(422, ['error' => $error]);
}

$phone = phone_digits($phone);
$notes = $notes === '' ? null : $notes;
$id = $me['id'];

$stmt = $conn->prepare('UPDATE users SET full_name = ?, phone = ?, notes = ? WHERE id = ?');
$stmt->bind_param('sssi', $name, $phone, $notes, $id);
$stmt->execute();

send_json(200, ['user' => current_user($conn)]);

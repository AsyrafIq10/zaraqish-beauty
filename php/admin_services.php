<?php
// Admin only. Changes the treatment menu in MySQL. Every successful action replies with the
// fresh menu {ok, groups, services}, so the page can redraw straight away.
// POST {action: "save_service", id?, group, name, normal, promo, promoOn, available, enquire, minutes}
// POST {action: "toggle", id, field: "promoOn"|"available", value}
// POST {action: "delete_service", id}
// POST {action: "add_group", name} | {action: "rename_group", id, name} | {action: "delete_group", id}
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/booking_rules.php';

$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}
if ($me['role'] !== 'admin') {
    send_json(403, ['error' => 'Only the admin can change services.']);
}
$adminId = $me['id'];

$in = read_json_post();
$action = is_string($in['action'] ?? null) ? $in['action'] : '';
$num = fn(string $k): ?float => (is_int($in[$k] ?? null) || is_float($in[$k] ?? null)) ? (float) $in[$k] : null;
$str = fn(string $k): string => is_string($in[$k] ?? null) ? trim($in[$k]) : '';
$done = fn(string $what) => send_json(200, ['ok' => true, 'message' => $what] + catalog($conn));

// Is this service or group still used by a booking in MySQL?
$hasBookings = function (string $sql, int $id) use ($conn): bool {
    $stmt = $conn->prepare($sql);
    $stmt->bind_param('i', $id);
    $stmt->execute();
    return (bool) $stmt->get_result()->fetch_row()[0];
};

if ($action === 'save_service') {
    $id      = id_from($in['id'] ?? '', 's');
    $group   = id_from($in['group'] ?? '', 'g');
    $name    = $str('name');
    $normal  = $num('normal');
    $promo   = ($in['promo'] ?? null) === null ? null : $num('promo');
    $promoOn = ($in['promoOn'] ?? false) === true;
    $minutes = is_int($in['minutes'] ?? null) ? $in['minutes'] : 0;
    $available = ($in['available'] ?? false) === true;
    $bookable  = ($in['enquire'] ?? false) !== true;

    // Same rules as the form in js/admin.js
    $error = null;
    if ($name === '' || mb_strlen($name) > 120) $error = 'Enter a service name (up to 120 characters).';
    elseif ($normal === null || $normal <= 0 || $normal > 99999) $error = 'Enter a normal price.';
    elseif (($in['promo'] ?? null) !== null && ($promo === null || $promo <= 0 || $promo >= $normal)) $error = 'Promotion price must be above 0 and below the normal price.';
    elseif ($promoOn && $promo === null) $error = 'Enter a promotion price, or turn the promotion off.';
    elseif ($minutes < 15 || $minutes > 240) $error = 'Duration must be 15 to 240 minutes.';
    if ($error !== null) {
        send_json(422, ['error' => $error]);
    }
    $stmt = $conn->prepare('SELECT id FROM categories WHERE id = ?');
    $stmt->bind_param('i', $group);
    $stmt->execute();
    if (!$stmt->get_result()->fetch_row()) {
        send_json(422, ['error' => 'Choose a group for the service.']);
    }

    $on = $promoOn ? 1 : 0; $av = $available ? 1 : 0; $bk = $bookable ? 1 : 0;
    if ($id === 0) {
        $stmt = $conn->prepare('INSERT INTO services (category_id, name, normal_price, promo_price, promo_on, is_available, is_bookable, duration_min)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $stmt->bind_param('isddiiii', $group, $name, $normal, $promo, $on, $av, $bk, $minutes);
        $stmt->execute();
        audit($conn, $adminId, 'service_add', $name);
        $done('Service added: ' . $name . '.');
    }
    $stmt = $conn->prepare('UPDATE services SET category_id = ?, name = ?, normal_price = ?, promo_price = ?, promo_on = ?,
                            is_available = ?, is_bookable = ?, duration_min = ? WHERE id = ?');
    $stmt->bind_param('isddiiiii', $group, $name, $normal, $promo, $on, $av, $bk, $minutes, $id);
    $stmt->execute();
    audit($conn, $adminId, 'service_edit', $name);
    $done('Service updated: ' . $name . '.');
}

if ($action === 'toggle') {
    $id = id_from($in['id'] ?? '', 's');
    $field = $in['field'] ?? '';
    $value = ($in['value'] ?? false) === true ? 1 : 0;
    $stmt = $conn->prepare('SELECT name, promo_price FROM services WHERE id = ?');
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $svc = $stmt->get_result()->fetch_assoc();
    if (!$svc) {
        send_json(404, ['error' => 'That service no longer exists.']);
    }
    if ($field === 'promoOn') {
        if ($value && $svc['promo_price'] === null) {
            send_json(422, ['error' => 'Add a promotion price first (Edit).']);
        }
        $stmt = $conn->prepare('UPDATE services SET promo_on = ? WHERE id = ?');
        $message = 'Promotion ' . ($value ? 'on' : 'off') . ' for ' . $svc['name'] . '.';
    } elseif ($field === 'available') {
        $stmt = $conn->prepare('UPDATE services SET is_available = ? WHERE id = ?');
        $message = $svc['name'] . ' is now ' . ($value ? 'available' : 'not available') . ' for booking.';
    } else {
        send_json(400, ['error' => 'Unknown setting.']);
    }
    $stmt->bind_param('ii', $value, $id);
    $stmt->execute();
    audit($conn, $adminId, 'service_toggle', $field . '=' . $value . ' ' . $svc['name']);
    $done($message);
}

if ($action === 'delete_service') {
    $id = id_from($in['id'] ?? '', 's');
    if ($hasBookings('SELECT COUNT(*) FROM appointments WHERE service_id = ?', $id)) {
        send_json(409, ['error' => 'This service has bookings, so it cannot be deleted. Untick Available to hide it instead.']);
    }
    $stmt = $conn->prepare('DELETE FROM services WHERE id = ?');
    $stmt->bind_param('i', $id);
    $stmt->execute();
    audit($conn, $adminId, 'service_delete', 's' . $id);
    $done('Service deleted.');
}

if ($action === 'add_group' || $action === 'rename_group') {
    $name = $str('name');
    if ($name === '' || mb_strlen($name) > 80) {
        send_json(422, ['error' => 'Enter a group name (up to 80 characters).']);
    }
    try {
        if ($action === 'add_group') {
            $stmt = $conn->prepare('INSERT INTO categories (name, sort_order) SELECT ?, COALESCE(MAX(sort_order), 0) + 1 FROM categories');
            $stmt->bind_param('s', $name);
        } else {
            $id = id_from($in['id'] ?? '', 'g');
            $stmt = $conn->prepare('UPDATE categories SET name = ? WHERE id = ?');
            $stmt->bind_param('si', $name, $id);
        }
        $stmt->execute();
    } catch (mysqli_sql_exception $e) {
        if ($e->getCode() === 1062) {
            send_json(409, ['error' => 'A group with that name already exists.']);
        }
        throw $e;
    }
    audit($conn, $adminId, $action, $name);
    $done(($action === 'add_group' ? 'Group added: ' : 'Group renamed to ') . $name . '.');
}

if ($action === 'delete_group') {
    $id = id_from($in['id'] ?? '', 'g');
    if ($hasBookings('SELECT COUNT(*) FROM appointments a JOIN services s ON s.id = a.service_id WHERE s.category_id = ?', $id)) {
        send_json(409, ['error' => 'Some services in this group have bookings, so the group cannot be deleted. Untick Available on them instead.']);
    }
    $conn->begin_transaction();
    $stmt = $conn->prepare('DELETE FROM services WHERE category_id = ?');
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $stmt = $conn->prepare('DELETE FROM categories WHERE id = ?');
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $conn->commit();
    audit($conn, $adminId, 'group_delete', 'g' . $id);
    $done('Group deleted.');
}

send_json(400, ['error' => 'Unknown action.']);

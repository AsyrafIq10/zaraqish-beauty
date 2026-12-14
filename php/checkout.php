<?php
// Customers only. Checks out the whole cart in one go and pays the 40% deposit (dummy payments).
// POST {items: [{service, date, start, qty}], notes, method: "card"|"duitnow", card: {name, number, expiry, cvv}, proof}
// -> 201 {order}. The server works out every price itself and re-checks every time slot, all inside
//    one database transaction: either every treatment is booked, or none is.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/booking_rules.php';
require __DIR__ . '/lib/booking_mail.php';

$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}
if ($me['role'] !== 'customer') {
    send_json(403, ['error' => 'Only customers can check out.']);
}
$myId = $me['id'];
$in = read_json_post();

$items  = is_array($in['items'] ?? null) ? array_values($in['items']) : [];
$notes  = trim(is_string($in['notes'] ?? null) ? $in['notes'] : '');
$method = $in['method'] ?? '';

if (!preg_match('/^01\d{8,9}$/', $me['phone'] ?? '')) {
    send_json(422, ['error' => 'Add your phone number in your profile before booking, so the shop can reach you.']);
}
if (!$items) {
    send_json(422, ['error' => 'Your cart is empty.']);
}
if (count($items) > MAX_CART_LINES) {
    send_json(422, ['error' => 'A cart can hold up to ' . MAX_CART_LINES . ' treatments.']);
}
if (mb_strlen($notes) > 300) {
    send_json(422, ['error' => 'Notes can be at most 300 characters.']);
}
if ($method !== 'card' && $method !== 'duitnow') {
    send_json(422, ['error' => 'Choose how to pay the deposit.', 'code' => 'payment']);
}

// 1. Check every cart line against the menu (never trust prices from the browser)
$lines = [];
$total = 0.0;
$stmt = $conn->prepare('SELECT * FROM services WHERE id = ?');
foreach ($items as $i => $item) {
    $bad = fn(string $msg, string $code = 'item') => send_json($code === 'slot' ? 409 : 422, ['error' => 'Treatment ' . ($i + 1) . ': ' . $msg, 'code' => $code, 'line' => $i]);
    $item = is_array($item) ? $item : [];
    $serviceId = id_from($item['service'] ?? '', 's');
    $date  = is_string($item['date'] ?? null) ? $item['date'] : '';
    $start = is_int($item['start'] ?? null) ? $item['start'] : -1;
    $qty   = is_int($item['qty'] ?? null) ? $item['qty'] : 0;

    $stmt->bind_param('i', $serviceId);
    $stmt->execute();
    $svc = $stmt->get_result()->fetch_assoc();
    if (!$svc || !$svc['is_available'] || !$svc['is_bookable']) {
        $bad('this treatment can no longer be booked online. Please remove it.', 'service');
    }
    if ($qty < 1 || $qty > MAX_PEOPLE) {
        $bad('choose 1 or 2 people.');
    }
    $minutes = (int) $svc['duration_min'];
    $error = slot_error($date, $start, $minutes);
    if ($error !== null) {
        $bad($error, 'slot');
    }
    $price = price_of($svc);
    $total += $price * $qty;
    $lines[] = ['service' => $serviceId, 'name' => $svc['name'], 'date' => $date, 'start' => $start,
                'minutes' => $minutes, 'qty' => $qty, 'price' => $price];
}
$total   = round($total, 2);
$deposit = deposit_of($total);

// 2. Payment details (checked before anything is saved)
$last4 = null;
$file  = null;
if ($method === 'card') {
    [$last4, $error] = check_demo_card($in['card'] ?? null);
    if ($error !== null) {
        send_json(422, ['error' => $error, 'code' => 'card']);
    }
} else {
    [$file, $error] = save_proof(is_string($in['proof'] ?? null) ? $in['proof'] : '');
    if ($error !== null) {
        send_json(422, ['error' => $error, 'code' => 'proof']);
    }
}
$dropFile = function () use ($file): void {
    $path = proof_path($file);
    if ($path !== null && is_file($path)) {
        unlink($path);
    }
};

// 3. Save everything in one transaction
$conn->begin_transaction();
try {
    // Lock each date's bookings, then check the lines one by one. Lines already accepted from this
    // cart count as busy too, so a cart cannot overbook a time by itself.
    $busy = [];
    foreach ($lines as $i => $l) {
        $busy[$l['date']] ??= busy_on($conn, $l['date'], true);
        if (!slot_free($busy[$l['date']], $l['start'], $l['minutes'], $l['qty'])) {
            $conn->rollback();
            $dropFile();
            send_json(409, ['error' => 'Treatment ' . ($i + 1) . ' (' . $l['name'] . '): that time has just been taken' .
                ($l['qty'] > 1 ? ' or has no room for ' . $l['qty'] . ' people' : '') . '. Choose another time.', 'code' => 'slot', 'line' => $i]);
        }
        $busy[$l['date']][] = ['start' => $l['start'], 'minutes' => $l['minutes'], 'qty' => $l['qty']];
    }

    // The order, with a new reference (try again in the rare case it already exists)
    $ref = '';
    $notesDb = $notes === '' ? null : $notes;
    for ($try = 0; $try < 5 && $ref === ''; $try++) {
        $candidate = new_reference();
        try {
            $stmt = $conn->prepare('INSERT INTO orders (reference, customer_id, total, deposit_amount, notes) VALUES (?, ?, ?, ?, ?)');
            $stmt->bind_param('sidds', $candidate, $myId, $total, $deposit, $notesDb);
            $stmt->execute();
            $ref = $candidate;
        } catch (mysqli_sql_exception $e) {
            if ($e->getCode() !== 1062) {
                throw $e;
            }
        }
    }
    if ($ref === '') {
        throw new RuntimeException('Could not create a unique order reference.');
    }
    $orderId = (int) $conn->insert_id;

    $stmt = $conn->prepare('INSERT INTO appointments (order_id, service_id, appointment_date, appointment_time, duration_min, quantity, price)
                            VALUES (?, ?, ?, ?, ?, ?, ?)');
    foreach ($lines as $l) {
        $time = sprintf('%02d:%02d:00', intdiv($l['start'], 60), $l['start'] % 60);
        $stmt->bind_param('iissiid', $orderId, $l['service'], $l['date'], $time, $l['minutes'], $l['qty'], $l['price']);
        $stmt->execute();
    }

    // Demo card: paid at once. DuitNow: waits for the admin to check the proof.
    $payStatus = $method === 'card' ? 'approved' : 'pending';
    $stmt = $conn->prepare('INSERT INTO payments (order_id, amount, method, card_last4, proof_path, status) VALUES (?, ?, ?, ?, ?, ?)');
    $stmt->bind_param('idssss', $orderId, $deposit, $method, $last4, $file, $payStatus);
    $stmt->execute();

    $conn->commit();
} catch (Throwable $e) {
    $conn->rollback();
    $dropFile();
    error_log($e->getMessage());
    send_json(500, ['error' => 'Your booking could not be saved. Please try again.']);
}

$order = fetch_order($conn, $ref);
send_order_email($order, 'submitted');
send_json(201, ['order' => $order]);

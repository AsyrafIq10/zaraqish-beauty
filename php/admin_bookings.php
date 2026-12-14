<?php
// Admin only. Works on whole orders (every treatment in a cart checkout together).
// GET  -> {orders: [...]} every order with its treatments
// POST {action: "confirm",  ref}                       -> Pending -> Confirmed, emails the customer
// POST {action: "decline",  ref, reason, refund_due}   -> Pending -> Declined, emails the customer
// POST {action: "refunded", ref}                       -> marks a due deposit refund as refunded
// POST {action: "delete",   ref}                       -> deletes the order, its treatments, payment and proof file
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/booking_rules.php';
require __DIR__ . '/lib/booking_mail.php';

$me = current_user($conn);
if ($me === null) {
    send_json(401, ['error' => 'Please log in again.']);
}
if ($me['role'] !== 'admin') {
    send_json(403, ['error' => 'Only the admin can manage bookings.']);
}
$adminId = $me['id'];

// ---- GET: all orders ----
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    send_json(200, ['orders' => fetch_orders($conn)]);
}

// ---- POST: change one order ----
$in = read_json_post();
$action = is_string($in['action'] ?? null) ? $in['action'] : '';
$ref = is_string($in['ref'] ?? null) ? $in['ref'] : '';
$row = $ref === '' ? null : order_row($conn, $ref);
if ($row === null) {
    send_json(404, ['error' => 'That booking no longer exists.']);
}
$id = (int) $row['id'];

if ($action === 'confirm' || $action === 'decline') {
    if ($row['status'] !== 'pending') {
        send_json(409, ['error' => 'This booking was already ' . $row['status'] . '.']);
    }
    if ($action === 'confirm') {
        $stmt = $conn->prepare("UPDATE orders SET status = 'confirmed' WHERE id = ?");
        $stmt->bind_param('i', $id);
    } else {
        $reason = trim(is_string($in['reason'] ?? null) ? $in['reason'] : '');
        if ($reason === '' || mb_strlen($reason) > 150) {
            send_json(422, ['error' => 'Give a short reason for declining (up to 150 characters).']);
        }
        $refund = ($in['refund_due'] ?? false) === true ? 'due' : 'none';
        $stmt = $conn->prepare("UPDATE orders SET status = 'declined', decline_reason = ?, refund_status = ? WHERE id = ?");
        $stmt->bind_param('ssi', $reason, $refund, $id);
    }
    $stmt->execute();

    // A DuitNow proof waiting for checking is accepted on confirm, rejected on decline.
    // A demo card payment was already approved at checkout and stays as it is.
    if ($row['pay_status'] === 'pending') {
        $payStatus = $action === 'confirm' ? 'approved' : 'rejected';
        $stmt = $conn->prepare('UPDATE payments SET status = ?, verified_by = ?, verification_date = NOW() WHERE order_id = ?');
        $stmt->bind_param('sii', $payStatus, $adminId, $id);
        $stmt->execute();
    }
    audit($conn, $adminId, 'order_' . $action, $ref);

    $order = fetch_order($conn, $ref);
    send_order_email($order, $action === 'confirm' ? 'confirmed' : 'declined');
    send_json(200, ['ok' => true, 'order' => $order]);
}

if ($action === 'refunded') {
    if ($row['refund_status'] !== 'due') {
        send_json(409, ['error' => 'No refund is due on this booking.']);
    }
    $stmt = $conn->prepare("UPDATE orders SET refund_status = 'refunded' WHERE id = ?");
    $stmt->bind_param('i', $id);
    $stmt->execute();
    audit($conn, $adminId, 'order_refunded', $ref);
    send_json(200, ['ok' => true]);
}

if ($action === 'delete') {
    // Its treatments and payment are deleted with it (ON DELETE CASCADE)
    $stmt = $conn->prepare('DELETE FROM orders WHERE id = ?');
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $path = proof_path($row['proof_path']);
    if ($path !== null && is_file($path)) {
        unlink($path);
    }
    audit($conn, $adminId, 'order_delete', $ref);
    send_json(200, ['ok' => true]);
}

send_json(400, ['error' => 'Unknown action.']);

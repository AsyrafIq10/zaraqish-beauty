<?php
// Booking rules and helpers shared by the services, cart checkout and booking endpoints in php/.
// Keep the numbers in step with SETTINGS at the top of js/data.js.
declare(strict_types=1);

date_default_timezone_set('Asia/Kuching'); // "today" and "already past" use Malaysian time

const OPEN_MIN        = 10 * 60;          // 10:00am, in minutes after midnight
const CLOSE_MIN       = 19 * 60;          // 7:00pm (a treatment must finish by then)
const SLOT_STEP       = 30;               // start times every 30 minutes
const CAPACITY        = 2;                // at most 2 customers at the same moment
const MAX_PEOPLE      = 2;                // quantity on one cart line (people coming together)
const MAX_CART_LINES  = 10;
const DEPOSIT_RATE    = 0.4;              // 40% deposit
const PROOF_DIR       = __DIR__ . '/../../uploads/proofs'; // DuitNow payment proofs; blocked from the browser by .htaccess
const PROOF_MAX_BYTES = 2 * 1024 * 1024;  // 2MB

// Demo card payments: only these published test numbers are accepted, so nobody types a real card
// into the prototype. The last one always fails, to show what a declined card looks like.
const TEST_CARDS = [
    '4242424242424242' => ['brand' => 'Visa',       'ok' => true],
    '5555555555554444' => ['brand' => 'Mastercard', 'ok' => true],
    '4000000000000002' => ['brand' => 'Visa',       'ok' => false],
];

// ---- Services ----------------------------------------------------------

// A services row in the shape the pages use. Ids get a letter (s12, g3) like the old browser data.
function service_public(array $r): array
{
    return [
        'id'        => 's' . $r['id'],
        'group'     => 'g' . $r['category_id'],
        'name'      => $r['name'],
        'normal'    => (float) $r['normal_price'],
        'promo'     => $r['promo_price'] === null ? null : (float) $r['promo_price'],
        'promoOn'   => (bool) $r['promo_on'],
        'available' => (bool) $r['is_available'],
        'enquire'   => !$r['is_bookable'],
        'minutes'   => (int) $r['duration_min'],
    ];
}

// The whole menu: {groups: [...], services: [...]}
function catalog(mysqli $conn): array
{
    $groups = [];
    $res = $conn->query('SELECT id, name FROM categories ORDER BY sort_order, id');
    while ($r = $res->fetch_assoc()) {
        $groups[] = ['id' => 'g' . $r['id'], 'name' => $r['name']];
    }
    $services = [];
    $res = $conn->query('SELECT s.* FROM services s JOIN categories c ON c.id = s.category_id ORDER BY c.sort_order, c.id, s.id');
    while ($r = $res->fetch_assoc()) {
        $services[] = service_public($r);
    }
    return ['groups' => $groups, 'services' => $services];
}

// Price actually charged: the promotion price when the promotion is on.
function price_of(array $svc): float
{
    $promoOn = $svc['promo_on'] && $svc['promo_price'] !== null;
    return round((float) ($promoOn ? $svc['promo_price'] : $svc['normal_price']), 2);
}

function deposit_of(float $price): float
{
    return round($price * DEPOSIT_RATE, 2);
}

// "s12" -> 12, "g3" -> 3 (also accepts plain numbers). Anything else -> 0.
function id_from(mixed $value, string $prefix): int
{
    $v = is_int($value) ? (string) $value : (is_string($value) ? $value : '');
    if (str_starts_with($v, $prefix)) {
        $v = substr($v, strlen($prefix));
    }
    return ctype_digit($v) ? (int) $v : 0;
}

// ---- Orders and their lines ---------------------------------------------

// Order header + customer + payment, for reading orders. Add a WHERE / ORDER BY after it.
const ORDER_SELECT = "SELECT o.id, o.reference, o.customer_id, o.total, o.deposit_amount, o.notes, o.status,
           o.decline_reason, o.refund_status, o.created_at,
           u.email, u.full_name, u.phone,
           p.method, p.card_last4, p.proof_path, p.status AS pay_status, p.created_at AS paid_at, p.verification_date
    FROM orders o
    JOIN users u ON u.id = o.customer_id
    LEFT JOIN payments p ON p.order_id = o.id";

// Reads orders with their lines. $where is SQL after WHERE (with ? placeholders), e.g. 'o.customer_id = ?'.
function fetch_orders(mysqli $conn, string $where = '1', string $types = '', array $params = [], string $order = 'o.created_at DESC'): array
{
    $stmt = $conn->prepare(ORDER_SELECT . " WHERE $where ORDER BY $order");
    if ($types !== '') {
        $stmt->bind_param($types, ...$params);
    }
    $stmt->execute();
    $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
    if (!$rows) {
        return [];
    }
    // All lines for these orders in one query
    $ids = array_map(fn($r) => (int) $r['id'], $rows);
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $conn->prepare("SELECT a.order_id, a.appointment_date, a.appointment_time, a.duration_min, a.quantity, a.price,
                                   s.name AS service_name
                            FROM appointments a LEFT JOIN services s ON s.id = a.service_id
                            WHERE a.order_id IN ($marks) ORDER BY a.appointment_date, a.appointment_time, a.id");
    $stmt->bind_param(str_repeat('i', count($ids)), ...$ids);
    $stmt->execute();
    $lines = [];
    foreach ($stmt->get_result()->fetch_all(MYSQLI_ASSOC) as $l) {
        $lines[(int) $l['order_id']][] = line_public($l);
    }
    return array_map(fn($r) => order_public($r, $lines[(int) $r['id']] ?? []), $rows);
}

function fetch_order(mysqli $conn, string $ref): ?array
{
    return fetch_orders($conn, 'o.reference = ?', 's', [$ref])[0] ?? null;
}

// The raw order row (with ids and the proof file name) for server-side checks.
function order_row(mysqli $conn, string $ref): ?array
{
    $stmt = $conn->prepare(ORDER_SELECT . ' WHERE o.reference = ?');
    $stmt->bind_param('s', $ref);
    $stmt->execute();
    return $stmt->get_result()->fetch_assoc() ?: null;
}

function minutes_of(string $time): int
{
    [$h, $m] = array_map('intval', explode(':', $time));
    return $h * 60 + $m;
}

// One line (treatment) of an order, in the shape the pages use.
function line_public(array $l): array
{
    $qty = (int) $l['quantity'];
    $price = (float) $l['price'];
    return [
        'service'  => $l['service_name'] ?? '(service removed)',
        'date'     => $l['appointment_date'],
        'start'    => minutes_of($l['appointment_time']),
        'minutes'  => (int) $l['duration_min'],
        'qty'      => $qty,
        'price'    => $price,
        'subtotal' => round($price * $qty, 2),
    ];
}

// An order in the shape the pages use.
function order_public(array $r, array $lines): array
{
    $refund = ['due' => 'Refund due', 'refunded' => 'Refunded'];
    $pay = ['pending' => 'Pending verification', 'approved' => 'Paid', 'rejected' => 'Not accepted'];
    return [
        'ref'        => $r['reference'],
        'user'       => $r['email'],
        'name'       => $r['full_name'],
        'phone'      => $r['phone'] ?? '',
        'email'      => $r['email'],
        'notes'      => $r['notes'] ?? '',
        'status'     => ucfirst($r['status']),
        'reason'     => $r['decline_reason'] ?? '',
        'refund'     => $refund[$r['refund_status']] ?? '',
        'total'      => (float) $r['total'],
        'deposit'    => (float) $r['deposit_amount'],
        'balance'    => round((float) $r['total'] - (float) $r['deposit_amount'], 2),
        'created'    => $r['created_at'],
        'method'     => $r['method'] ?? '',
        'methodText' => $r['method'] === 'card' ? 'Demo card •••• ' . $r['card_last4'] : ($r['method'] === 'duitnow' ? 'DuitNow transfer' : ''),
        'payStatus'  => $pay[$r['pay_status'] ?? ''] ?? '',
        'paidAt'     => $r['paid_at'] ?? '',
        'hasProof'   => !empty($r['proof_path']),
        'items'      => $lines,
    ];
}

// Places already taken on one date by active orders (pending or confirmed), as [{start, minutes, qty}].
// With $lock = true (inside a transaction) other checkouts for that date wait until we finish.
function busy_on(mysqli $conn, string $date, bool $lock = false): array
{
    $sql = "SELECT a.appointment_time, a.duration_min, a.quantity FROM appointments a JOIN orders o ON o.id = a.order_id
            WHERE a.appointment_date = ? AND o.status IN ('pending','confirmed')" . ($lock ? ' FOR UPDATE' : '');
    $stmt = $conn->prepare($sql);
    $stmt->bind_param('s', $date);
    $stmt->execute();
    $busy = [];
    foreach ($stmt->get_result()->fetch_all(MYSQLI_ASSOC) as $r) {
        $busy[] = ['start' => minutes_of($r['appointment_time']), 'minutes' => (int) $r['duration_min'], 'qty' => (int) $r['quantity']];
    }
    return $busy;
}

// Same rule as slotFree() in js/data.js: at every moment of the treatment, the people already booked
// plus the $qty new people must fit in CAPACITY.
function slot_free(array $busy, int $start, int $minutes, int $qty = 1): bool
{
    $end = $start + $minutes;
    $overlap = array_values(array_filter($busy, fn($b) => $b['start'] < $end && $b['start'] + $b['minutes'] > $start));
    $points = [$start];
    foreach ($overlap as $b) {
        if ($b['start'] > $start) {
            $points[] = $b['start'];
        }
    }
    foreach ($points as $t) {
        $people = 0;
        foreach ($overlap as $b) {
            if ($b['start'] <= $t && $b['start'] + $b['minutes'] > $t) {
                $people += $b['qty'];
            }
        }
        if ($people + $qty > CAPACITY) {
            return false;
        }
    }
    return true;
}

function valid_date(string $d): bool
{
    $dt = DateTime::createFromFormat('!Y-m-d', $d);
    return $dt !== false && $dt->format('Y-m-d') === $d;
}

// Checks a date and start time (minutes after midnight). Returns an error message or null.
function slot_error(string $date, int $start, int $minutes): ?string
{
    if (!valid_date($date)) {
        return 'Choose a valid date.';
    }
    if ($start < OPEN_MIN || $start % SLOT_STEP !== 0 || $start + $minutes > CLOSE_MIN) {
        return 'Choose an available time between 10:00am and 7:00pm.';
    }
    $today = date('Y-m-d');
    $now = (int) date('G') * 60 + (int) date('i');
    if ($date < $today || ($date === $today && $start <= $now)) {
        return 'That time has already passed. Choose a later time.';
    }
    return null;
}

function new_reference(): string
{
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, so it is easy to read out
    $ref = 'ZQ-';
    for ($i = 0; $i < 6; $i++) {
        $ref .= $chars[random_int(0, strlen($chars) - 1)];
    }
    return $ref;
}

// ---- Payments ----------------------------------------------------------

// Checks a demo card. Returns [last 4 digits, null] or [null, error message].
function check_demo_card(mixed $card): array
{
    $c = is_array($card) ? $card : [];
    $name   = trim(is_string($c['name'] ?? null) ? $c['name'] : '');
    $number = preg_replace('/[\s-]/', '', is_string($c['number'] ?? null) ? $c['number'] : '');
    $expiry = trim(is_string($c['expiry'] ?? null) ? $c['expiry'] : '');
    $cvv    = is_string($c['cvv'] ?? null) ? $c['cvv'] : '';

    if ($name === '' || !preg_match("/^[\p{L} .'-]{2,60}$/u", $name)) {
        return [null, 'Enter the name on the card.'];
    }
    if (!preg_match('/^\d{16}$/', $number)) {
        return [null, 'Card number must be 16 digits.'];
    }
    if (!isset(TEST_CARDS[$number])) {
        return [null, 'Demo only: use the test card 4242 4242 4242 4242. Never enter a real card.'];
    }
    if (!preg_match('/^(0[1-9]|1[0-2])\/(\d{2})$/', $expiry, $m)) {
        return [null, 'Enter the expiry date as MM/YY.'];
    }
    $lastDay = (new DateTime('20' . $m[2] . '-' . $m[1] . '-01'))->modify('last day of this month')->format('Y-m-d');
    if ($lastDay < date('Y-m-d')) {
        return [null, 'This card has expired.'];
    }
    if (!preg_match('/^\d{3}$/', $cvv)) {
        return [null, 'CVV must be 3 digits.'];
    }
    if (!TEST_CARDS[$number]['ok']) {
        return [null, 'Card declined by the bank (test card for a failed payment). Try another card.'];
    }
    return [substr($number, -4), null];
}

// Saves a DuitNow payment proof sent as a data URL (data:image/jpeg;base64,...).
// Checks the real file type, not just the name. Returns [file name, null] or [null, error message].
function save_proof(string $dataUrl): array
{
    if (!preg_match('#^data:image/(jpeg|png);base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m)) {
        return [null, 'Upload your payment proof (JPG or PNG).'];
    }
    $bytes = base64_decode($m[2], true);
    if ($bytes === false || $bytes === '') {
        return [null, 'The payment proof could not be read. Please upload it again.'];
    }
    if (strlen($bytes) > PROOF_MAX_BYTES) {
        return [null, 'Payment proof must be a JPG or PNG of 2MB or less.'];
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png'][$mime] ?? null;
    if ($ext === null || @getimagesizefromstring($bytes) === false) {
        return [null, 'That file is not a JPG or PNG image.'];
    }
    if (!is_dir(PROOF_DIR) && !mkdir(PROOF_DIR, 0755, true)) {
        return [null, 'Payment proofs cannot be saved right now. Please try again later.'];
    }
    // Random name: never use the uploaded file name (no directory traversal, no guessing).
    $name = bin2hex(random_bytes(16)) . '.' . $ext;
    if (file_put_contents(PROOF_DIR . '/' . $name, $bytes) === false) {
        return [null, 'Payment proofs cannot be saved right now. Please try again later.'];
    }
    return [$name, null];
}

// Full path of a stored proof, or null if the stored name looks wrong.
function proof_path(?string $name): ?string
{
    if ($name === null || !preg_match('/^[a-f0-9]{32}\.(jpg|png)$/', $name)) {
        return null;
    }
    return PROOF_DIR . '/' . $name;
}

// Records an admin action in audit_log (NFR-14). Never stops the main action if it fails.
function audit(mysqli $conn, int $adminId, string $action, string $details): void
{
    try {
        $stmt = $conn->prepare('INSERT INTO audit_log (admin_id, action, details) VALUES (?, ?, ?)');
        $details = mb_substr($details, 0, 255);
        $stmt->bind_param('iss', $adminId, $action, $details);
        $stmt->execute();
    } catch (mysqli_sql_exception $e) {
        error_log($e->getMessage());
    }
}

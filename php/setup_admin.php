<?php
// One-time browser setup script to create the initial Admin account on shared web hosting
// (InfinityFree, ByetHost, TinkerHost, etc.) where terminal/CLI access is unavailable.
// SECURITY: Delete this file from your server immediately after creating your admin account!
declare(strict_types=1);
require __DIR__ . '/db.php';
require __DIR__ . '/lib/validate.php';

// Change this key before uploading to public hosting
const SETUP_KEY = 'ZARAQISH-SETUP-2026';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

// Check if an admin account already exists in MySQL
$res = $conn->query("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'");
$adminCount = (int) ($res->fetch_assoc()['cnt'] ?? 0);

$error = '';
$success = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $adminCount === 0) {
    $key   = trim((string) ($_POST['setup_key'] ?? ''));
    $name  = clean_name((string) ($_POST['full_name'] ?? ''));
    $email = strtolower(trim((string) ($_POST['email'] ?? '')));
    $pass  = (string) ($_POST['password'] ?? '');
    $pass2 = (string) ($_POST['password2'] ?? '');

    if (!hash_equals(SETUP_KEY, $key)) {
        $error = 'Invalid Setup Key.';
    } elseif ($pass !== $pass2) {
        $error = 'Password and confirmation do not match.';
    } else {
        $error = name_error($name) ?? email_error($email) ?? password_error($pass) ?? '';
    }

    if ($error === '') {
        $hash = password_hash($pass, PASSWORD_DEFAULT);
        try {
            $stmt = $conn->prepare(
                "INSERT INTO users (full_name, email, password_hash, role, consent_at)
                 VALUES (?, ?, ?, 'admin', NOW())"
            );
            $stmt->bind_param('sss', $name, $email, $hash);
            $stmt->execute();
            $adminCount = 1;
            $success = "Admin account created for {$email}. Delete php/setup_admin.php from your server now!";
        } catch (mysqli_sql_exception $e) {
            $error = $e->getCode() === 1062
                ? 'That email is already registered.'
                : 'Database error while creating admin account.';
        }
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Initial Admin Setup | Zaraqish</title>
  <link rel="stylesheet" href="../css/style.css">
</head>
<body>
  <header><nav>
    <a class="brand" href="../index.html"><img src="../img/logo.jpg" alt="Zaraqish logo">ZARAQISH</a>
    <a href="../login.html" class="push">Go to Login</a>
  </nav></header>
  <main>
    <section class="narrow login">
      <h1>Initial Admin Setup</h1>
      <?php if ($success !== ''): ?>
        <div class="box">
          <p class="ok"><b><?= htmlspecialchars($success, ENT_QUOTES, 'UTF-8') ?></b></p>
          <p><br><a class="btn" href="../login.html">Log in as Admin</a></p>
        </div>
      <?php elseif ($adminCount > 0): ?>
        <div class="box">
          <p><b>Setup locked:</b> An admin account already exists in the database.</p>
          <p class="small">For security, remove <code>php/setup_admin.php</code> from your hosting folder.</p>
          <p><br><a class="btn" href="../login.html">Go to Login</a></p>
        </div>
      <?php else: ?>
        <p class="small">Use this one-time setup page on web hosting where terminal access is unavailable. Delete <code>php/setup_admin.php</code> once finished.</p>
        <form method="post" novalidate>
          <label for="setup_key">Setup Key *</label>
          <input type="password" id="setup_key" name="setup_key" required>

          <label for="full_name">Admin Full Name *</label>
          <input type="text" id="full_name" name="full_name" maxlength="100" value="<?= htmlspecialchars((string) ($_POST['full_name'] ?? ''), ENT_QUOTES, 'UTF-8') ?>" required>

          <label for="email">Admin Email *</label>
          <input type="email" id="email" name="email" maxlength="150" value="<?= htmlspecialchars((string) ($_POST['email'] ?? ''), ENT_QUOTES, 'UTF-8') ?>" required>

          <label for="password">Password *</label>
          <input type="password" id="password" name="password" required>
          <p class="small">6 to 8 characters, with at least 1 uppercase letter, 1 number and 1 special character. No spaces.</p>

          <label for="password2">Confirm Password *</label>
          <input type="password" id="password2" name="password2" required>

          <?php if ($error !== ''): ?>
            <p class="error" role="alert"><?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8') ?></p>
          <?php endif; ?>
          <button class="btn" type="submit">Create Admin Account</button>
        </form>
      <?php endif; ?>
    </section>
  </main>
</body>
</html>

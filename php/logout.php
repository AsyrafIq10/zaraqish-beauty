<?php
// POST {} with the CSRF token -> ends the session.
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';

read_json_post();
end_session();
send_json(200, ['ok' => true]);

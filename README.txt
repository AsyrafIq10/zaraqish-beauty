ZARAQISH PROTOTYPE (HTML, CSS, JavaScript, PHP + MySQL)

SETUP (first time)
1. Put the project folder in C:\xampp\htdocs\ (any folder name works; below it is called zaraqish).
2. Open the XAMPP Control Panel and start Apache and MySQL.
3. Create the database: open http://localhost/phpmyadmin > Import > choose database\zaraqish_db.sql > Import.
   (It creates zaraqish_db itself. If it says a table already exists, drop zaraqish_db first.)
   Already have zaraqish_db from before bookings moved to MySQL? Import
   database\upgrade_bookings_services.sql once instead (it keeps your accounts).
4. Create the admin account from PowerShell, in the project folder:
     C:\xampp\php\php.exe php\create_admin.php
   It asks for an email, full name and password. The password shows as you type.
5. Open http://localhost/zaraqish/  (it must be opened through Apache; double-clicking the
   HTML files does not work, because login talks to PHP).
Database settings (host, user, password, database name) are in php/db.php.

ACCOUNTS AND LOGIN
- Accounts are stored in MySQL (table users). Passwords are saved with password_hash(), never as text.
- Login, register and logout go through PHP sessions (php/login.php, register.php, logout.php, me.php).
- One login page for both roles: login.html. Log in with your EMAIL and password.
  Admin -> admin area (admin.html). Customer -> Home page.
- Customers create their own account on register.html. Admins are only created with php/create_admin.php.
- Password rules: 6 to 8 characters, at least 1 uppercase letter, 1 number and 1 special character,
  no spaces. 5 wrong passwords in a row lock the account for 15 minutes.
- Inactive sessions end after 15 minutes (admin) or 30 minutes (customer).

CART, CHECKOUT AND RECEIPT
- Anyone (even logged out) can browse, search and add treatments to the cart: Services > Add to cart,
  or Book. Each cart line is one treatment + date + time + number of people (1 or 2; the shop takes
  2 customers at once). The cart is kept in this browser (localStorage "zq_cart", choices only, no
  prices or personal details) and is emptied after checkout or logout.
- cart.html shows date, time, price, people (quantity), subtotal, total, 40% deposit and balance.
- Checkout as a visitor sends you to register.html (or Log in); you come back to checkout.html after.
- Payment (dummy transactions only), always the 40% deposit; the balance is paid at the shop:
    Demo card: paid at once. Only test cards work: 4242 4242 4242 4242 (any future MM/YY, any
      3-digit CVV). 4000 0000 0000 0002 shows a declined card. Only the last 4 digits are stored.
    DuitNow transfer: upload a payment proof; the admin checks it when confirming the booking.
- After paying, receipt.html shows the payment receipt (on screen, with Print / Save as PDF), and the
  same receipt is emailed. Customers open it again from My Booking; the admin from Bookings.

BOOKINGS AND SERVICES (MySQL)
- The treatment menu is in tables categories + services. Every page loads it from php/services.php,
  and the admin changes it through php/admin_services.php.
- One checkout = one row in orders (reference, total, deposit, status), one row per cart line in
  appointments (date, time, quantity, unit price) and one row in payments (method, status).
  php/checkout.php works out every price and the deposit itself, and re-checks every time inside one
  database transaction: either every treatment is booked or none is.
- The admin confirms or declines a whole order (php/admin_bookings.php).
- DuitNow proofs are checked on the server (real JPG or PNG, 2MB or less), saved with a random name
  in uploads/proofs/ (blocked from the browser by .htaccess) and shown only to the admin and the
  customer, through php/payment_proof.php. Proof files are not committed to Git.
- Booking emails (payment receipt, confirmed, declined) are written and sent by the server.
- Admin actions on bookings and services are recorded in table audit_log.
- Open pages check for changes every 30 seconds (new bookings for the admin, status changes for
  the customer).
- Reports have one row per treatment, with quantity, subtotal and payment; the CSV adds the
  deposit share (40% of each subtotal).

STILL A PROTOTYPE
- No HTTPS on localhost. Use test data only: no real customer details or real payments.

Pages
- index.html, services.html, gallery.html, contact.html   open to everyone
- login.html                    login for customers and admin (email + password)
- register.html                 new customers create an account (full name, email, phone,
                                optional notes, password); they are logged in straight away
- booking.html, cart.html       open to everyone (choose treatments, fill the cart)
- checkout.html, check.html     customers only; logged-out visitors go to register/login first and come back
- receipt.html                  the customer who paid, and the admin
- profile.html                  customer details (full name, phone, notes) and password change, saved
                                in MySQL. The email is the login and cannot be changed here.
                                (Open it from the profile icon and name at the top right, which also has Logout.)
- admin.html                    admin only, with its own sidebar:
                                Dashboard, Users, Bookings, Services, Reports
                                Users lists every account from MySQL, with Edit (full name, phone, notes,
                                new password) and Delete. The admin cannot delete the account they are
                                signed in with, or an account that has bookings.

Try it
1. Logged out, open Services and press Add to cart on a treatment. Pick a date, the number of
   people and a time, then Add to cart. Add another treatment if you like, then open Cart.
2. Press Checkout: you are sent to register. Create a customer account (or Log in); you land on
   Checkout. Name, phone and email come from the account; add optional notes.
3. Pay the deposit with the demo card 4242 4242 4242 4242 (or DuitNow + a sample proof image).
   The payment receipt opens; try Print / Save as PDF. The receipt is also emailed.
4. Log out, log in with your admin email, and confirm or decline the order under Bookings.
5. Log back in as the customer and check My Booking for the status, decline reason and receipt.
   After login customers land on the Home page.
6. Admin > Reports: choose Daily, Weekly (Mon to Sun) or Monthly and step back / forward with the
   arrows (Today jumps back), or Custom From/To dates. A breakdown table shows each hour, day or
   week of the period (orders, people, booked value, deposits). Also search, filter by status, print / save as PDF,
   or download CSV. Exports leave out customer notes and payment proofs. CSV cells that start with
   = + - @ are prefixed with ' so spreadsheet apps do not run them as formulas.

Report figures (based on the bookings currently shown)
- Confirmed booking value: total price of Confirmed bookings
- Deposits received: deposits of Confirmed and Pending bookings, plus Declined ones whose deposit is
  marked Refund due or Refunded
- Balance to collect: price minus deposit for Confirmed bookings
- Refunds due: Declined bookings still marked Refund due (count and amount)
- Most booked service: Declined bookings are not counted

To confirm with the owner
- Service durations, opening hours, deposit terms, real bank account and QR, shop WhatsApp number
- Who performs injectable treatments, and whether the premises are licensed
- Whether Acne, Scars, Pigmentation or Eyebag/Wrinkle treatments involve injections

Settings are at the top of js/data.js (browser) and php/lib/booking_rules.php (server); keep them
the same. Login code: js/auth.js (browser) and php/ (server).
To reset everything: drop zaraqish_db in phpMyAdmin, import database\zaraqish_db.sql again,
create the admin again with php\create_admin.php, and empty uploads\proofs\ (keep .htaccess).

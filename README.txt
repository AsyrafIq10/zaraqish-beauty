ZARAQISH PROTOTYPE (HTML, CSS, JavaScript, PHP + MySQL for accounts)

SETUP (first time)
1. Put the project folder in C:\xampp\htdocs\ (any folder name works; below it is called zaraqish).
2. Open the XAMPP Control Panel and start Apache and MySQL.
3. Create the database: open http://localhost/phpmyadmin > Import > choose database\zaraqish_db.sql > Import.
   (It creates zaraqish_db itself. If it says a table already exists, drop zaraqish_db first.)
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

STILL A PROTOTYPE
- Bookings, receipts and service changes are still stored in this browser only (localStorage).
  A phone and a PC do not share them. Moving them to MySQL is the next step.
- No HTTPS on localhost. Use test data only: no real customer details or real payments.

Pages
- index.html, services.html, gallery.html, contact.html   open to everyone
- login.html                    login for customers and admin (email + password)
- register.html                 new customers create an account (full name, email, phone,
                                optional notes, password); they are logged in straight away
- booking.html, check.html      customers only; logged-out visitors go to login first and come back
- profile.html                  customer details (full name, phone, notes) and password change, saved
                                in MySQL. The email is the login and cannot be changed here.
                                (Open it from the profile icon and name at the top right, which also has Logout.)
- admin.html                    admin only, with its own sidebar:
                                Dashboard, Users, Bookings, Services, Reports
                                Users lists every account from MySQL, with Edit (full name, phone, notes,
                                new password) and Delete. The admin cannot delete the account they are
                                signed in with. Deleting a user keeps their bookings; they show as
                                "(deleted)" in Bookings.

Try it
1. Register a customer on register.html (or log in with one you made). Then open Services, pick a
   service and press Book; you return to the booking with that service selected. Name, phone and
   email come from the account, so the customer only adds optional notes.
2. Finish the booking (sample receipt image needed).
3. Log out, log in with your admin email, and confirm or decline it under Bookings.
4. Log back in as the customer and check My Booking for the status and any decline reason.
   After login customers land on the Home page.
5. Admin > Reports: search, filter by appointment dates and status, print / save as PDF,
   or download CSV. Exports leave out customer notes and receipts. CSV cells that start with
   = + - @ are prefixed with ' so spreadsheet apps do not run them as formulas.

Report figures (based on the bookings currently shown)
- Confirmed booking value: total price of Confirmed bookings
- Deposits received: deposits of Confirmed and Pending bookings, plus Declined ones whose deposit is
  marked Refund due or Refunded
- Balance to collect: price minus deposit for Confirmed bookings
- Refunds due: Declined bookings still marked Refund due (count and amount)
- Most booked service: Declined bookings are not counted

Not real yet
- Bookings and service changes are saved in this browser only (see STILL A PROTOTYPE above).
- Bookings made before accounts moved to MySQL are linked to old usernames, so they do not appear
  under any customer's My Booking.

To confirm with the owner
- Service durations, opening hours, deposit terms, real bank account and QR, shop WhatsApp number
- Who performs injectable treatments, and whether the premises are licensed
- Whether Acne, Scars, Pigmentation or Eyebag/Wrinkle treatments involve injections

Settings are at the top of js/data.js. Login code: js/auth.js (browser) and php/ (server).
To reset bookings and services: clear this site's data in the browser.
To reset accounts: drop zaraqish_db in phpMyAdmin, import database\zaraqish_db.sql again,
and create the admin again with php\create_admin.php.

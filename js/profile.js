// Profile page: save details and change password through PHP (php/profile.php, php/password.php).
(function () {
  // Show a message under the form and as a pop-up (green when ok, red when not)
  const say = (id, text, ok) => { $(id).textContent = text; $(id).classList.toggle("ok", !!ok); toast(text, ok ? "success" : "error"); };

  // Put the signed-in user's details into the form
  function fill() {
    const u = currentUser();
    if (!u) return;
    $("pUser").value = u.email;
    $("pName").value = u.name;
    $("pPhone").value = u.phone || "";
    $("pNotes").value = u.notes || "";
  }

  // Save details: the server checks the rules and saves to MySQL
  $("profileForm").onsubmit = async e => {
    e.preventDefault();
    const r = await saveProfile({ name: $("pName").value, phone: $("pPhone").value, notes: $("pNotes").value });
    if (r.error) return say("profileMsg", r.error);
    fill(); renderNav();   // show the saved values, and the new name in the header
    say("profileMsg", "Details saved.", true);
  };

  // Change password
  $("passForm").onsubmit = async e => {
    e.preventDefault();
    const current = $("pwCurrent").value, next = $("pwNew").value, confirm = $("pwConfirm").value;
    if (!current) return say("passMsg", "Enter your current password.");
    if (next !== confirm) return say("passMsg", "New password and confirmation do not match.");
    const r = await changePassword(current, next);
    if (r.error) return say("passMsg", r.error);
    $("passForm").reset();
    say("passMsg", "Password changed. Use the new password next time you log in.", true);
  };

  fill();
  SERVER_CHECK.then(u => { if (u) fill(); });   // refill once the server confirms the latest details
})();
// ===== Valix Apps Script for the OLD website (registration, email codes, live board, Cashfree) =====
var OTP_TTL = 600;
var VERIFIED_TTL = 1800;
var MAX_TRIES = 5;
var MAX_SENDS_PER_HOUR = 5;
var BR_POINTS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1];

// Entry fee per squad in rupees, kept on the server so players cannot change it
var FEES = {
  "Free Fire|Battle Royale": 100,
  "Free Fire|Clash Squad": 200
};

function doGet(e) {
  var p = e.parameter || {};
  var cb = (p.callback || "").replace(/[^A-Za-z0-9_]/g, "");
  var email = String(p.email || "").trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  var out;
  if (p.action === "board") {
    out = getBoard(String(p.game || ""), String(p.mode || ""));
  } else if (p.action === "order") {
    out = createOrder(p, cache);
  } else if (p.action === "signup") {
    out = signupPlayer(p, cache);
  } else if (p.action === "login") {
    out = loginPlayer(p, cache);
  } else if (p.action === "me") {
    out = mePlayer(String(p.token || ""));
  } else if (p.action === "logout") {
    out = logoutPlayer(String(p.token || ""));
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    out = { ok: false, reason: "Enter a valid email." };
  } else if (p.action === "send") {
    out = sendCode(email, cache);
  } else if (p.action === "verify") {
    out = checkCode(email, String(p.code || "").trim(), cache);
  } else {
    out = { ok: false, reason: "Unknown request." };
  }
  return reply(out, cb);
}

function doPost(e) {
  var d = JSON.parse(e.postData.contents);

  // Cashfree webhook: confirm the payment, then mark the team as paid
  if (d.data && d.data.order) {
    handleWebhook(d);
    return ContentService.createTextOutput("ok");
  }

  // Registration form
  var email = String(d.email || "").trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  if (!email || !cache.get("ver:" + email)) {
    return ContentService.createTextOutput("not verified");
  }
  var shotLink = saveShot(d);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Registrations") || ss.insertSheet("Registrations");
  if (sh.getLastRow() === 0) {
    sh.appendRow(["Time","Game","Mode","Team","Captain","WhatsApp","Email","Platform","P1","P2","P3","P4","Sub","Fee","UTR","OptIn","Screenshot"]);
  }
  sh.appendRow([new Date(), d.game, d.mode, d.team, d.captain, d.phone, d.email, d.platform, d.p1, d.p2, d.p3, d.p4, d.p5, d.fee, d.utr, d.optin, shotLink]);
  var info = JSON.parse(JSON.stringify(d));
  delete info.shot;
  info.screenshot = shotLink || "none";
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), "New Valix registration: " + d.team, JSON.stringify(info, null, 2));
  return ContentService.createTextOutput("ok");
}

// ---------- Email codes ----------
function sendCode(email, cache) {
  var sentKey = "sent:" + email;
  var sent = parseInt(cache.get(sentKey) || "0", 10);
  if (sent >= MAX_SENDS_PER_HOUR) {
    return { ok: false, reason: "Too many codes sent. Try again in an hour." };
  }
  var code = makeCode();
  cache.put("otp:" + email, JSON.stringify({ code: code, tries: 0 }), OTP_TTL);
  cache.put(sentKey, String(sent + 1), 3600);
  MailApp.sendEmail({
    to: email,
    subject: "Your Valix registration code",
    body: "Your code is " + code + ". It expires in 10 minutes.\n\nIf you did not ask for this, you can ignore this email.",
    name: "Valix"
  });
  return { ok: true };
}

function checkCode(email, code, cache) {
  var raw = cache.get("otp:" + email);
  if (!raw) return { ok: false, reason: "Code expired. Send a new one." };
  var rec = JSON.parse(raw);
  if (rec.code !== code) {
    rec.tries += 1;
    if (rec.tries >= MAX_TRIES) {
      cache.remove("otp:" + email);
      return { ok: false, reason: "Too many wrong tries. Send a new code." };
    }
    cache.put("otp:" + email, JSON.stringify(rec), OTP_TTL);
    return { ok: false, reason: "Wrong code. Check the email and try again." };
  }
  cache.remove("otp:" + email);
  cache.put("ver:" + email, "1", VERIFIED_TTL);
  return { ok: true };
}

function makeCode() {
  var hex = Utilities.getUuid().replace(/-/g, "").slice(0, 12);
  return ("00000" + (parseInt(hex, 16) % 1000000)).slice(-6);
}

function reply(obj, cb) {
  var body = JSON.stringify(obj);
  if (cb) {
    return ContentService.createTextOutput(cb + "(" + body + ");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Payment screenshots ----------
function saveShot(d) {
  if (!d.shot || d.shot.indexOf("base64,") === -1) return "";
  var bytes = Utilities.base64Decode(d.shot.split("base64,")[1]);
  var blob = Utilities.newBlob(bytes, "image/jpeg", (d.team || "team") + "-" + new Date().getTime() + ".jpg");
  var folders = DriveApp.getFoldersByName("Valix Payments");
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder("Valix Payments");
  return folder.createFile(blob).getUrl();
}

// ---------- Live board ----------
function getBoard(game, mode) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Leaderboard");
  if (!sh || sh.getLastRow() < 2) return { ok: true, rows: [], updated: new Date().toISOString() };
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  var totals = {};
  data.forEach(function (r) {
    if (String(r[1]).trim().toLowerCase() !== game.trim().toLowerCase()) return;
    if (String(r[2]).trim().toLowerCase() !== mode.trim().toLowerCase()) return;
    var team = String(r[3]).trim();
    if (!team) return;
    var t = totals[team] || (totals[team] = { team: team, matches: 0, kills: 0, points: 0, wins: 0 });
    var kills = parseInt(r[5], 10) || 0;
    var place = parseInt(r[4], 10);
    t.matches += 1;
    t.kills += kills;
    if (String(r[4]).trim().toUpperCase() === "W") t.wins += 1;
    if (!isNaN(place) && place >= 1 && place <= BR_POINTS.length) t.points += BR_POINTS[place - 1];
    t.points += kills;
  });
  var rows = Object.keys(totals).map(function (k) { return totals[k]; });
  if (mode.trim().toLowerCase() === "clash squad") {
    rows.forEach(function (t) { t.points = t.wins; });
  }
  rows.sort(function (a, b) { return b.points - a.points || b.wins - a.wins || b.kills - a.kills; });
  return { ok: true, rows: rows, updated: new Date().toISOString() };
}

// ---------- Cashfree ----------
function cfBase() {
  return PropertiesService.getScriptProperties().getProperty("CF_ENV") === "production"
    ? "https://api.cashfree.com"
    : "https://sandbox.cashfree.com";
}

function cfHeaders() {
  var props = PropertiesService.getScriptProperties();
  return {
    "x-client-id": props.getProperty("CF_APP_ID"),
    "x-client-secret": props.getProperty("CF_SECRET"),
    "x-api-version": "2023-08-01",
    "Content-Type": "application/json"
  };
}

function getPaymentsSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Payments") || ss.insertSheet("Payments");
  if (sh.getLastRow() === 0) {
    sh.appendRow(["Time","OrderID","Status","Game","Mode","Team","Captain","Email","Phone","Amount","Slot"]);
  }
  return sh;
}

function createOrder(p, cache) {
  var email = String(p.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !cache.get("ver:" + email)) {
    return { ok: false, reason: "Verify your email first." };
  }
  var amount = FEES[String(p.game) + "|" + String(p.mode)];
  if (!amount) return { ok: false, reason: "Payments are not open for this game yet." };

  var props = PropertiesService.getScriptProperties();
  var phone = String(p.phone || "").replace(/\D/g, "").slice(-10);
  var orderId = "VX" + new Date().getTime() + Math.floor(Math.random() * 1000);
  var body = {
    order_id: orderId,
    order_amount: amount,
    order_currency: "INR",
    customer_details: {
      customer_id: "cust" + new Date().getTime(),
      customer_email: email,
      customer_phone: phone
    },
    order_meta: { return_url: props.getProperty("SITE_URL") + "/?order_id={order_id}" },
    order_note: String(p.team || "").slice(0, 100)
  };
  var res = UrlFetchApp.fetch(cfBase() + "/pg/orders", {
    method: "post",
    headers: cfHeaders(),
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });
  var data = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200 || !data.payment_session_id) {
    return { ok: false, reason: "Could not start payment. Check your phone number and try again." };
  }
  getPaymentsSheet().appendRow([new Date(), orderId, "PENDING", p.game, p.mode, p.team, p.captain, email, phone, amount, ""]);
  return {
    ok: true,
    paymentSessionId: data.payment_session_id,
    mode: props.getProperty("CF_ENV") === "production" ? "production" : "sandbox"
  };
}

function handleWebhook(d) {
  var orderId = d.data.order.order_id;
  // Never trust the webhook body alone: ask Cashfree for the real order status
  var res = UrlFetchApp.fetch(cfBase() + "/pg/orders/" + encodeURIComponent(orderId), {
    method: "get",
    headers: cfHeaders(),
    muteHttpExceptions: true
  });
  var order = JSON.parse(res.getContentText());
  if (order.order_status !== "PAID") return;

  var sh = getPaymentsSheet();
  var rows = sh.getDataRange().getValues();
  var paidCount = 0;
  var target = -1;
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][2] === "PAID") paidCount++;
    if (String(rows[i][1]) === orderId) target = i + 1;
  }
  if (target < 0) return;
  if (sh.getRange(target, 3).getValue() === "PAID") return;

  var slot = paidCount + 1;
  sh.getRange(target, 3).setValue("PAID");
  sh.getRange(target, 11).setValue(slot);
  var team = sh.getRange(target, 6).getValue();
  var email = sh.getRange(target, 8).getValue();
  var group = PropertiesService.getScriptProperties().getProperty("GROUP_LINK") || "(link coming soon)";
  MailApp.sendEmail({
    to: email,
    name: "Valix",
    subject: "Payment confirmed: your slot is " + slot,
    body: "Hi " + team + ",\n\nYour payment is confirmed and your team has slot " + slot + ".\n\nJoin the team group: " + group + "\n\nRoom IDs and rules are posted on the website and our Instagram. Good luck!"
  });
}

// ---------- Player accounts (email code sign-in, no password) ----------
// Points are a plain number kept for your records. They have no cash value.
var SESSION_DAYS = 30;

function getPlayersSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Players") || ss.insertSheet("Players");
  if (sh.getLastRow() === 0) {
    sh.appendRow(["Created", "Name", "Email", "Phone", "Points", "Token", "TokenSetAt"]);
  }
  return sh;
}

function findPlayer(sh, email) {
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][2]).trim().toLowerCase() === email) {
      return { row: i + 1, data: rows[i] };
    }
  }
  return null;
}

function newSessionToken(sh, rowNumber) {
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, "");
  sh.getRange(rowNumber, 6).setValue(token);
  sh.getRange(rowNumber, 7).setValue(new Date().getTime());
  return token;
}

function publicPlayer(data) {
  return { name: String(data[1]), email: String(data[2]), points: Number(data[4]) || 0 };
}

function checkEmailVerified(p, cache) {
  var email = String(p.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !cache.get("ver:" + email)) {
    return { ok: false, reason: "Verify your email first." };
  }
  return { ok: true, email: email };
}

function signupPlayer(p, cache) {
  var v = checkEmailVerified(p, cache);
  if (!v.ok) return v;
  var name = String(p.name || "").trim().slice(0, 40);
  if (!name) return { ok: false, reason: "Enter your name." };
  var sh = getPlayersSheet();
  if (findPlayer(sh, v.email)) return { ok: false, reason: "An account already exists for this email. Log in instead." };
  var phone = String(p.phone || "").replace(/\D/g, "").slice(-10);
  sh.appendRow([new Date(), name, v.email, phone, 0, "", ""]);
  var found = findPlayer(sh, v.email);
  var token = newSessionToken(sh, found.row);
  return { ok: true, token: token, player: publicPlayer(found.data) };
}

function loginPlayer(p, cache) {
  var v = checkEmailVerified(p, cache);
  if (!v.ok) return v;
  var sh = getPlayersSheet();
  var found = findPlayer(sh, v.email);
  if (!found) return { ok: false, needsSignup: true, reason: "No account for this email yet." };
  var token = newSessionToken(sh, found.row);
  return { ok: true, token: token, player: publicPlayer(found.data) };
}

function mePlayer(token) {
  if (!token) return { ok: false };
  var rows = getPlayersSheet().getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][5] && String(rows[i][5]) === token) {
      var age = new Date().getTime() - Number(rows[i][6]);
      if (age > SESSION_DAYS * 24 * 3600 * 1000) return { ok: false };
      return { ok: true, player: publicPlayer(rows[i]) };
    }
  }
  return { ok: false };
}

function logoutPlayer(token) {
  if (!token) return { ok: true };
  var sh = getPlayersSheet();
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][5] && String(rows[i][5]) === token) {
      sh.getRange(i + 1, 6).setValue("");
    }
  }
  return { ok: true };
}


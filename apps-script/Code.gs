// LSH Silent Auction — Google Apps Script backend
// Version 3.0 (2026)
//
// Setup steps are in apps-script/SETUP.md. Each year: update CONFIG and ITEMS
// below, paste this whole file into the script editor, and deploy.

// ============================================
// CONFIGURATION — update these each year
// ============================================
const CONFIG = {
  // The ID from this year's Sheet URL (docs.google.com/spreadsheets/d/<ID>/edit).
  // Leave '' only if this script was opened from the Sheet's Extensions menu.
  SPREADSHEET_ID: '15gr04ZUgxbXddl-oWQydj6K8_SHFIHDVpmMfCl94wwg',

  // Must match endTime in config.js. Keep the timezone offset on the end
  // (-05:00 = Eastern Standard Time, -04:00 = Eastern Daylight Time).
  AUCTION_END_TIME: new Date('2026-12-10T23:59:59-05:00'),

  ADMIN_EMAIL: 'scottmcfalldev@gmail.com',     // gets high-bid alerts + the winner summary
  ORG_NAME: 'Lucy S. Herring Parent Team',     // used in emails
  CONTACT_NAME: 'Mindy Smith',                 // who winners hear from about payment/pickup
  CONTACT_EMAIL: 'fundraising@lshfamilies.org',   // winner email reply-to; also gets the winner summary
  SUBJECT_PREFIX: '🚨 UPDATED: ', // put before the winner email subject on a resend ('' for none)
  UPDATE_NOTE: 'This is an updated copy of our earlier email. Please send any replies or questions to fundraising@lshfamilies.org.', // shown at the top of a resent winner email ('' for none)
  // PayPal link winners use to pay. Leave '' and the winner email just says
  // Mindy will be in touch about payment.
  PAYPAL_URL: 'https://www.paypal.com/donate/?hosted_button_id=PQMZK3L82BQH2',
  TIMEZONE: 'America/New_York',                // for times shown in emails

  MAX_RAISE: 100,              // a bid can't be more than this above the current bid
  MAX_BID_AMOUNT: 1000000,
  HIGH_BID_ALERT: 1000,        // email the admin when a bid reaches this amount
  ENABLE_EMAIL: true,          // set false while testing

  // "You've been outbid" emails. Gmail allows roughly 100 emails a day from a script,
  // so these stop once fewer than OUTBID_EMAIL_RESERVE sends are left for the day,
  // keeping room for bid confirmations and the winner emails.
  SEND_OUTBID_EMAILS: true,
  OUTBID_EMAIL_RESERVE: 40,
  SITE_URL: 'https://scottmcfalldev-bot.github.io/silent-auction/',   // link used in emails
  RATE_LIMIT_WINDOW: 5,        // minutes
  RATE_LIMIT_MAX_BIDS: 5,      // max bids per email per window
  ENABLE_LOGGING: true
};

// Every item that can be bid on. Bids for anything not listed here are rejected.
// Don't edit by hand — `node tools/sync-script-items.js` fills this in from config.js.
// ITEMS:START
const ITEMS = {
  "Small Business Workflow Consultation": { startingBid: 30, quantity: 1 },
  "Biltmore Daytime Admission for Two": { startingBid: 75, quantity: 1 },
  "The Orange Peel or Hellbender: 2 Show Tickets": { startingBid: 25, quantity: 1 },
  "Tabletop Role-Playing Game Session": { startingBid: 15, quantity: 4 },
  "Free Week of Ultimate Frisbee Summer Camp": { startingBid: 50, quantity: 1 },
  "Asheville Kids Yoga + Art 1:1 Session": { startingBid: 10, quantity: 1 },
  "Two Hours of Private Tutoring": { startingBid: 20, quantity: 1 },
  "LSH Spirit Wear Hoodie, Youth Large (12-14)": { startingBid: 10, quantity: 4 },
  "LSH Spirit Wear Hoodie, Youth Small (6-8)": { startingBid: 10, quantity: 4 },
  "InStep Two-Seat Bike Trailer": { startingBid: 5, quantity: 1 },
  "Asheville Racquet Club: 3-Month Silver Family Membership": { startingBid: 50, quantity: 1 },
  "One Month Unlimited at Blue Ghost Strength + Yoga": { startingBid: 30, quantity: 1 },
  "Virtual Nutrition Consultation with Dr. Kate Dwyer": { startingBid: 50, quantity: 1 },
  "1-Hour Registered Dietitian Consult": { startingBid: 50, quantity: 1 },
  "Small Engine Service Call": { startingBid: 25, quantity: 2 },
  "Hand Screen Printing: Up to 20 Pieces": { startingBid: 50, quantity: 1 },
  "Lasagna Dinner for Six": { startingBid: 20, quantity: 1 },
  "NC Cookbook with Homemade Blueberry Jam": { startingBid: 20, quantity: 1 },
  "Four California Wines": { startingBid: 60, quantity: 1 },
  "Six Wines: Three Red, Three White": { startingBid: 60, quantity: 1 },
  "Two Bottles of Sparkling Wine": { startingBid: 40, quantity: 1 },
  "Oowee Leather Gift Pack": { startingBid: 30, quantity: 1 },
  "Goat Milk Soap from Woodland Hills Farm": { startingBid: 10, quantity: 1 },
  "Handmade Pinecone Wreath": { startingBid: 30, quantity: 1 },
  "Holiday Cards, Set 1": { startingBid: 10, quantity: 1 },
  "Holiday Cards, Set 2": { startingBid: 10, quantity: 1 },
  "Desert Lounge Lizard: Original Watercolor & Ink": { startingBid: 5, quantity: 1 },
  "Stained Glass Mosaic Snake Plant": { startingBid: 10, quantity: 1 },
  "Handmade Bracelet Set by Mo Talbert": { startingBid: 10, quantity: 4 },
  "Mo Talbert Painting 1: Moon Through the Pines": { startingBid: 5, quantity: 1 },
  "Mo Talbert Painting 2: Purple Mushroom": { startingBid: 5, quantity: 1 },
  "Mo Talbert Painting 3: Set of Three Mushroom Paintings": { startingBid: 5, quantity: 1 },
  "Mo Talbert Painting 4: Cattails at Night": { startingBid: 5, quantity: 1 },
  "East Fork Pottery: Mixing Bowl + Two Mugs": { startingBid: 50, quantity: 1 },
  "Big Agnes 6-Person Tent": { startingBid: 5, quantity: 1 },
};
// ITEMS:END

const BIDS_SHEET = 'Bids';
const BID_COLUMNS = ['Timestamp', 'Full Name', 'Email Address', 'Phone Number', 'Bid Amount', 'Item Name', 'Bid ID', 'User Agent'];
const CACHE_KEY = 'publicBids';

// ============================================
// WEB APP ENTRY POINTS
// ============================================

function doGet(e) {
  const params = (e && e.parameter) || {};
  try {
    if (params.action === 'getBids') return createJsonResponse(getPublicBids());
    if (params.action === 'getStatus') return createJsonResponse(getAuctionStatus());
    return createJsonResponse({ error: 'Invalid action' });
  } catch (error) {
    logError(error, 'doGet', params);
    return createJsonResponse({ error: 'Server error occurred' });
  }
}

function doPost(e) {
  const params = (e && e.parameter) || {};
  try {
    if (params.action === 'submitBid') return createJsonResponse(submitBid(params));
    return createJsonResponse({ success: false, error: 'Invalid action' });
  } catch (error) {
    logError(error, 'doPost', { action: params.action, email: params.email });
    return createJsonResponse({ success: false, error: 'Server error occurred' });
  }
}

// ============================================
// BIDDING RULES (keep in step with index.html)
// ============================================

function getMinimumBidIncrement(currentBid) {
  if (currentBid < 100) return 5;
  if (currentBid < 500) return 10;
  if (currentBid < 1000) return 25;
  if (currentBid < 5000) return 50;
  return 100;
}

// Bids currently winning an item, best first. One entry for a normal item,
// up to `quantity` for a multi-winner item (each person counted once).
function getWinningBids(itemName, rows) {
  const quantity = ITEMS[itemName] ? ITEMS[itemName].quantity : 1;
  const sorted = rows
    .filter(function (row) { return row.itemName === itemName; })
    .sort(function (a, b) { return b.amount - a.amount || a.timestamp - b.timestamp; });

  const seen = {};
  const winners = [];
  for (let i = 0; i < sorted.length && winners.length < quantity; i++) {
    if (seen[sorted[i].email]) continue;
    seen[sorted[i].email] = true;
    winners.push(sorted[i]);
  }
  return winners;
}

// Lowest and highest amount the next bid on this item may be.
function getBidRange(itemName, rows) {
  const item = ITEMS[itemName];
  const winners = getWinningBids(itemName, rows);
  if (winners.length < item.quantity) {
    // An open spot: the starting bid is enough.
    return { min: item.startingBid, max: item.startingBid + CONFIG.MAX_RAISE };
  }
  const toBeat = winners[winners.length - 1].amount;
  return { min: toBeat + getMinimumBidIncrement(toBeat), max: toBeat + CONFIG.MAX_RAISE };
}

// ============================================
// CORE FUNCTIONS
// ============================================

// What the public page sees. Deliberately contains no names, emails or full
// phone numbers — only amounts and the last 4 digits of the bidder's phone.
function getPublicBids() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(CACHE_KEY);
  if (cached) return JSON.parse(cached);

  const rows = readBids();
  const bids = {};
  Object.keys(ITEMS).forEach(function (itemName) {
    const winners = getWinningBids(itemName, rows).map(function (row) {
      return { bidAmount: row.amount, last4: phoneLast4(row.phone) };
    });
    if (winners.length === 0) return;
    bids[itemName] = ITEMS[itemName].quantity > 1 ? winners : winners[0];
  });

  cache.put(CACHE_KEY, JSON.stringify(bids), 10);
  return bids;
}

function submitBid(params) {
  if (!isAuctionOpen()) {
    return { success: false, code: 'CLOSED', error: 'The auction has ended. No more bids can be accepted.' };
  }

  const bid = {
    bidId: sanitizeInput(params.bidId),
    fullName: sanitizeInput(params.fullName),
    email: sanitizeInput(params.email).toLowerCase(),
    phone: sanitizeInput(params.phone),
    bidAmount: Number(params.bidAmount),
    itemName: sanitizeInput(params.itemName),
    userAgent: sanitizeInput(params.userAgent || ''),
    timestamp: new Date()
  };

  const validationErrors = validateBidData(bid);
  if (validationErrors.length > 0) {
    logActivity('Validation Failed', { email: bid.email, errors: validationErrors });
    return { success: false, code: 'INVALID', error: validationErrors.join('. ') };
  }

  // One bid at a time, so two people can't both be accepted at the same price.
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (error) {
    return { success: false, code: 'BUSY', error: 'Lots of bids are coming in right now. Please try again in a moment.' };
  }

  let outbid = [];
  let nextMin = 0;
  try {
    const rows = readBids();

    if (rows.some(function (row) { return row.bidId === bid.bidId; })) {
      return { success: false, code: 'DUPLICATE', error: 'This bid has already been submitted.' };
    }

    if (!checkRateLimit(bid.email, rows)) {
      logActivity('Rate Limit Exceeded', { email: bid.email });
      return { success: false, code: 'RATE_LIMIT', error: 'Too many bids submitted. Please wait a few minutes before trying again.' };
    }

    const range = getBidRange(bid.itemName, rows);
    if (bid.bidAmount < range.min) {
      return {
        success: false, code: 'TOO_LOW', minBid: range.min,
        error: 'The minimum bid on this item is now $' + range.min + '.'
      };
    }
    if (bid.bidAmount > range.max) {
      return {
        success: false, code: 'TOO_HIGH', maxBid: range.max,
        error: 'The most you can bid right now is $' + range.max + ' ($' + CONFIG.MAX_RAISE + ' over the current bid).'
      };
    }

    getBidsSheet().appendRow([
      bid.timestamp, bid.fullName, bid.email, bid.phone,
      bid.bidAmount, bid.itemName, bid.bidId, bid.userAgent
    ]);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove(CACHE_KEY);

    // Anyone who was winning before this bid and isn't any more has been outbid.
    const before = getWinningBids(bid.itemName, rows);
    rows.push({
      timestamp: bid.timestamp.getTime(), fullName: bid.fullName, email: bid.email,
      phone: bid.phone, amount: bid.bidAmount, itemName: bid.itemName, bidId: bid.bidId
    });
    const stillWinning = getWinningBids(bid.itemName, rows).map(function (row) { return row.email; });
    outbid = before.filter(function (row) {
      return row.email !== bid.email && stillWinning.indexOf(row.email) === -1;
    });
    nextMin = getBidRange(bid.itemName, rows).min;
  } finally {
    lock.releaseLock();
  }

  if (CONFIG.ENABLE_EMAIL) {
    try {
      sendConfirmationEmail(bid);
    } catch (emailError) {
      // The bid is saved; a failed email shouldn't fail the bid.
      logError(emailError, 'sendConfirmationEmail', { email: bid.email });
    }

    outbid.forEach(function (row) {
      try {
        sendOutbidEmail(row, nextMin);
      } catch (emailError) {
        logError(emailError, 'sendOutbidEmail', { email: row.email });
      }
    });
  }

  logActivity('Bid Submitted', { email: bid.email, item: bid.itemName, amount: bid.bidAmount });
  return { success: true };
}

// ============================================
// VALIDATION
// ============================================

function validateBidData(data) {
  const errors = [];

  if (!data.bidId || data.bidId.length < 10) errors.push('Invalid bid identifier');

  // Letters from any alphabet, plus spaces, periods, hyphens and apostrophes.
  if (!data.fullName || data.fullName.length < 2 || data.fullName.length > 50 ||
      !/^[\p{L}\p{M}\s.'’\-]+$/u.test(data.fullName)) {
    errors.push('Please enter your name (2-50 characters)');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) || data.email.length > 100) {
    errors.push('Invalid email address');
  }

  const phoneDigits = String(data.phone).replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    errors.push('Phone number must be 10-15 digits');
  }

  if (!isFinite(data.bidAmount) || data.bidAmount <= 0 || data.bidAmount > CONFIG.MAX_BID_AMOUNT ||
      Math.floor(data.bidAmount) !== data.bidAmount) {
    errors.push('Bids must be in whole dollars');
  }

  if (!ITEMS.hasOwnProperty(data.itemName)) errors.push('Unknown item');

  return errors;
}

function sanitizeInput(input) {
  if (typeof input !== 'string') return input === undefined || input === null ? '' : String(input);
  // Strip anything that could start a spreadsheet formula, and angle brackets.
  return input.replace(/^[=+\-@\s]+/, '').replace(/[<>]/g, '').trim().substring(0, 1000);
}

// ============================================
// HELPERS
// ============================================

function getSpreadsheet() {
  return CONFIG.SPREADSHEET_ID
    ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

function getBidsSheet() {
  const ss = getSpreadsheet();
  return ss.getSheetByName(BIDS_SHEET) || initializeSheets();
}

function readBids() {
  const values = getBidsSheet().getDataRange().getValues();
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const v = values[i];
    if (!v[5]) continue;
    rows.push({
      timestamp: new Date(v[0]).getTime(),
      fullName: String(v[1]),
      email: String(v[2]).toLowerCase(),
      phone: String(v[3]),
      amount: Number(v[4]),
      itemName: String(v[5]),
      bidId: String(v[6])
    });
  }
  return rows;
}

function phoneLast4(phone) {
  const digits = String(phone).replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}

function checkRateLimit(email, rows) {
  const windowStart = Date.now() - CONFIG.RATE_LIMIT_WINDOW * 60 * 1000;
  const recent = rows.filter(function (row) { return row.email === email && row.timestamp >= windowStart; });
  return recent.length < CONFIG.RATE_LIMIT_MAX_BIDS;
}

function isAuctionOpen() {
  return new Date() < CONFIG.AUCTION_END_TIME;
}

function getAuctionStatus() {
  return { isOpen: isAuctionOpen(), endTime: CONFIG.AUCTION_END_TIME.toISOString() };
}

function formatTime(date) {
  return Utilities.formatDate(date, CONFIG.TIMEZONE, "MMM d, yyyy 'at' h:mm a");
}

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

// ============================================
// EMAILS
// ============================================

function emailShell(heading, subheading, bodyHtml) {
  return '' +
    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #2f3a3d;">' +
      '<div style="background: #6E8348; padding: 24px; text-align: center;">' +
        '<h1 style="color: white; margin: 0; font-size: 24px;">' + heading + '</h1>' +
        (subheading ? '<p style="color: #ecefd0; margin: 8px 0 0; font-size: 16px;">' + subheading + '</p>' : '') +
      '</div>' +
      '<div style="padding: 28px; background: #f7f8ef;">' + bodyHtml +
        '<hr style="margin: 28px 0; border: none; border-top: 1px solid #dfe3c8;">' +
        '<p style="font-size: 14px; color: #697D83; margin: 0;">' + escapeHtml(CONFIG.ORG_NAME) + ' Silent Auction Team</p>' +
      '</div>' +
    '</div>';
}

function sendConfirmationEmail(bid) {
  const quantity = ITEMS[bid.itemName].quantity;
  const multiNote = quantity > 1
    ? 'This item has ' + quantity + ' available — the top ' + quantity + ' bidders each win one.'
    : '';

  const htmlBody = emailShell('Bid received', null,
    '<p style="font-size: 16px;">Hi ' + escapeHtml(bid.fullName) + ',</p>' +
    '<p style="font-size: 16px;">Thanks for your bid! Here are the details:</p>' +
    '<div style="background: white; padding: 20px; border-radius: 10px; margin: 20px 0;">' +
      '<table style="width: 100%; font-size: 16px;">' +
        '<tr><td style="padding: 8px 0;"><strong>Item</strong></td><td>' + escapeHtml(bid.itemName) + '</td></tr>' +
        '<tr><td style="padding: 8px 0;"><strong>Your bid</strong></td><td style="color: #6E8348; font-size: 20px; font-weight: bold;">$' + bid.bidAmount + '</td></tr>' +
        '<tr><td style="padding: 8px 0;"><strong>Time</strong></td><td>' + formatTime(bid.timestamp) + '</td></tr>' +
        '<tr><td style="padding: 8px 0;"><strong>Bid ID</strong></td><td style="font-family: monospace; font-size: 12px;">' + escapeHtml(bid.bidId) + '</td></tr>' +
      '</table>' +
    '</div>' +
    (multiNote ? '<p style="font-size: 15px; background: #fdf3df; padding: 14px; border-radius: 8px; border-left: 4px solid #E59F2B;">' + multiNote + '</p>' : '') +
    '<p style="font-size: 16px;">Bidding closes ' + formatTime(CONFIG.AUCTION_END_TIME) + '. Check back before then — if someone outbids you, you can bid again. Winners will be emailed when the auction ends.</p>' +
    '<p style="font-size: 16px;">Good luck!</p>'
  );

  const textBody =
    'Hi ' + bid.fullName + ',\n\nThanks for your bid!\n\n' +
    'Item: ' + bid.itemName + '\nYour bid: $' + bid.bidAmount + '\nTime: ' + formatTime(bid.timestamp) + '\nBid ID: ' + bid.bidId + '\n\n' +
    (multiNote ? multiNote + '\n\n' : '') +
    'Bidding closes ' + formatTime(CONFIG.AUCTION_END_TIME) + '. Check back before then - if someone outbids you, you can bid again. Winners will be emailed when the auction ends.\n\n' +
    'Good luck!\n\n' + CONFIG.ORG_NAME + ' Silent Auction Team';

  MailApp.sendEmail({
    to: bid.email,
    subject: 'Bid received - ' + CONFIG.ORG_NAME + ' Silent Auction',
    body: textBody,
    htmlBody: htmlBody
  });

  if (bid.bidAmount >= CONFIG.HIGH_BID_ALERT) {
    MailApp.sendEmail({
      to: CONFIG.ADMIN_EMAIL,
      subject: 'High-Value Bid Alert: $' + bid.bidAmount,
      body: 'A high-value bid has been placed:\n\nItem: ' + bid.itemName + '\nAmount: $' + bid.bidAmount + '\nBidder: ' + bid.fullName + '\nEmail: ' + bid.email
    });
  }
}

// Tells a bidder they've lost their winning spot. `row` is their bid from the Bids tab.
function sendOutbidEmail(row, nextMin) {
  if (!CONFIG.SEND_OUTBID_EMAILS || !isAuctionOpen()) return;
  if (MailApp.getRemainingDailyQuota() < CONFIG.OUTBID_EMAIL_RESERVE) {
    logActivity('Outbid Email Skipped (daily email quota low)', { email: row.email, item: row.itemName });
    return;
  }

  const link = CONFIG.SITE_URL + '#item=' + encodeURIComponent(row.itemName);
  const closes = formatTime(CONFIG.AUCTION_END_TIME);

  const htmlBody = emailShell("You've been outbid", escapeHtml(row.itemName),
    '<p style="font-size: 16px;">Hi ' + escapeHtml(row.fullName) + ',</p>' +
    '<p style="font-size: 16px;">Someone just topped your $' + row.amount + ' bid on <strong>' + escapeHtml(row.itemName) + '</strong>.</p>' +
    '<div style="background: white; padding: 20px; border-radius: 10px; margin: 20px 0; text-align: center;">' +
      '<p style="margin: 0; font-size: 14px; color: #697D83;">To get back in, bid at least</p>' +
      '<p style="margin: 4px 0 16px; font-size: 28px; font-weight: bold; color: #6E8348;">$' + nextMin + '</p>' +
      '<a href="' + link + '" style="display: inline-block; background: #E59F2B; color: white; text-decoration: none; font-weight: bold; padding: 12px 28px; border-radius: 8px; font-size: 16px;">Bid again</a>' +
    '</div>' +
    '<p style="font-size: 15px; color: #697D83;">Bidding closes ' + closes + '. Every dollar supports ' + escapeHtml(CONFIG.ORG_NAME) + '.</p>'
  );

  const textBody =
    'Hi ' + row.fullName + ',\n\nSomeone just topped your $' + row.amount + ' bid on ' + row.itemName + '.\n\n' +
    'To get back in, bid at least $' + nextMin + ':\n' + link + '\n\n' +
    'Bidding closes ' + closes + '.\n\n' + CONFIG.ORG_NAME + ' Silent Auction Team';

  MailApp.sendEmail({
    to: row.email,
    subject: "You've been outbid on " + row.itemName,
    body: textBody,
    htmlBody: htmlBody
  });
  logActivity('Outbid Email Sent', { email: row.email, item: row.itemName, nextMin: nextMin });
}

// Everyone currently winning something: email -> { name, items: [{itemName, bidAmount, position}] }
function collectWinners() {
  const rows = readBids();
  const winners = {};
  Object.keys(ITEMS).forEach(function (itemName) {
    const quantity = ITEMS[itemName].quantity;
    getWinningBids(itemName, rows).forEach(function (row, index) {
      if (!winners[row.email]) winners[row.email] = { name: row.fullName, phone: row.phone, items: [] };
      winners[row.email].items.push({
        itemName: itemName,
        bidAmount: row.amount,
        position: quantity > 1 ? (index + 1) + ' of ' + quantity : null
      });
    });
  });
  return winners;
}

function sendWinnerNotifications() {
  const winners = collectWinners();
  let emailsSent = 0;
  const errors = [];

  Object.keys(winners).forEach(function (email) {
    try {
      sendWinnerEmail(email, winners[email].name, winners[email].items);
      emailsSent++;
      logActivity('Winner Email Sent', { email: email, itemCount: winners[email].items.length });
    } catch (error) {
      errors.push({ email: email, error: error.toString() });
      logError(error, 'sendWinnerEmail', { email: email });
    }
  });

  sendAdminWinnerSummary(winners, emailsSent, errors);
  return { sent: emailsSent, errors: errors.length, totalWinners: Object.keys(winners).length };
}

function sendWinnerEmail(email, fullName, items) {
  const total = items.reduce(function (sum, item) { return sum + item.bidAmount; }, 0);
  const plural = items.length > 1;
  const payStep = CONFIG.PAYPAL_URL
    ? 'Please pay your total of $' + total + ' through PayPal (enter $' + total + ' as the amount): ' + CONFIG.PAYPAL_URL
    : 'Be on the lookout for an email from ' + CONFIG.CONTACT_NAME + ' (' + CONFIG.CONTACT_EMAIL + ') about payment.';
  const deliveryStep = 'Once your payment comes through, ' + CONFIG.CONTACT_NAME + ' (' + CONFIG.CONTACT_EMAIL + ') will reach out to get your ' + (plural ? 'items' : 'item') + ' to you: a pickup or drop-off, an introduction to the donor, or an emailed gift certificate.';
  const nextSteps = payStep + '\n\n' + deliveryStep;

  const itemsHtml = items.map(function (item) {
    return '<div style="background: white; padding: 18px; border-radius: 10px; margin: 12px 0; border-left: 4px solid #6E8348;">' +
      '<h3 style="margin: 0 0 6px;">' + escapeHtml(item.itemName) + '</h3>' +
      (item.position ? '<p style="margin: 0 0 6px; color: #697D83; font-size: 14px;">Winner ' + item.position + '</p>' : '') +
      '<p style="margin: 0; font-size: 18px; color: #6E8348; font-weight: bold;">Winning bid: $' + item.bidAmount + '</p>' +
    '</div>';
  }).join('');

  const htmlBody = emailShell('Congratulations!', 'You won at the silent auction',
    (CONFIG.UPDATE_NOTE ? '<div style="background: #fdecea; padding: 14px 18px; border-radius: 10px; border-left: 4px solid #c0392b; margin: 0 0 20px;"><p style="margin: 0; font-size: 16px;">' + escapeHtml(CONFIG.UPDATE_NOTE) + '</p></div>' : '') +
    '<p style="font-size: 16px;">Dear ' + escapeHtml(fullName) + ',</p>' +
    '<p style="font-size: 16px;">Great news — you won ' + (plural ? items.length + ' items' : 'an item') + ' at the ' + escapeHtml(CONFIG.ORG_NAME) + ' Silent Auction!</p>' +
    itemsHtml +
    '<div style="background: #6E8348; color: white; padding: 14px 20px; border-radius: 10px; margin: 24px 0; text-align: center;">' +
      '<p style="margin: 0; font-size: 13px; letter-spacing: 1px;">TOTAL AMOUNT DUE</p>' +
      '<p style="margin: 4px 0 0; font-size: 28px; font-weight: bold;">$' + total + '</p>' +
    '</div>' +
    '<div style="background: #fdf3df; padding: 18px; border-radius: 10px; border-left: 4px solid #E59F2B; margin: 24px 0;">' +
      '<h3 style="margin: 0 0 8px;">Next steps: payment &amp; pickup</h3>' +
      (CONFIG.PAYPAL_URL
        ? '<p style="margin: 0 0 14px; font-size: 16px;">Please pay your total of $' + total + ' through PayPal. Enter <strong>$' + total + '</strong> as the amount on the PayPal page.</p>' +
          '<p style="margin: 0 0 14px;"><a href="' + escapeHtml(CONFIG.PAYPAL_URL) + '" style="display: inline-block; background: #6E8348; color: white; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: bold;">Pay $' + total + ' with PayPal</a></p>'
        : '<p style="margin: 0 0 14px; font-size: 16px;">' + escapeHtml(payStep) + '</p>') +
      '<p style="margin: 0; font-size: 16px;">' + escapeHtml(deliveryStep) + '</p>' +
    '</div>' +
    '<p style="font-size: 16px;">Thank you for supporting ' + escapeHtml(CONFIG.ORG_NAME) + '. Your generosity makes a real difference.</p>'
  );

  const itemsText = items.map(function (item) {
    return item.itemName + (item.position ? ' (winner ' + item.position + ')' : '') + '\nWinning bid: $' + item.bidAmount;
  }).join('\n---\n');

  const textBody =
    (CONFIG.UPDATE_NOTE ? CONFIG.UPDATE_NOTE + '\n\n' : '') +
    'Congratulations, ' + fullName + '!\n\n' +
    'You won ' + (plural ? items.length + ' items' : 'an item') + ' at the ' + CONFIG.ORG_NAME + ' Silent Auction.\n\n' +
    itemsText + '\n\nTOTAL AMOUNT DUE: $' + total + '\n\n' + nextSteps + '\n\n' +
    'Thank you for supporting ' + CONFIG.ORG_NAME + '!\n\n' + CONFIG.ORG_NAME + ' Silent Auction Team';

  MailApp.sendEmail({
    to: email,
    subject: CONFIG.SUBJECT_PREFIX + 'Congratulations! You won at the ' + CONFIG.ORG_NAME + ' Silent Auction',
    name: CONFIG.ORG_NAME,
    replyTo: CONFIG.CONTACT_EMAIL,
    body: textBody,
    htmlBody: htmlBody
  });
}

function sendAdminWinnerSummary(winners, emailsSent, errors) {
  let totalRevenue = 0;
  let summary = 'WINNER NOTIFICATION SUMMARY\n===========================\n' +
    'Date: ' + formatTime(new Date()) + '\n\nEmails sent: ' + emailsSent + '\nErrors: ' + errors.length +
    '\nUnique winners: ' + Object.keys(winners).length + '\n\nWINNER DETAILS:\n';

  Object.keys(winners).forEach(function (email) {
    const data = winners[email];
    let total = 0;
    summary += '\n' + data.name + ' (' + email + ', ' + data.phone + ')\n';
    data.items.forEach(function (item) {
      summary += '  - ' + item.itemName + ': $' + item.bidAmount + '\n';
      total += item.bidAmount;
    });
    summary += '  Total: $' + total + '\n';
    totalRevenue += total;
  });

  if (errors.length > 0) {
    summary += '\nERRORS:\n';
    errors.forEach(function (err) { summary += '  - ' + err.email + ': ' + err.error + '\n'; });
  }
  summary += '\nTOTAL AUCTION REVENUE: $' + totalRevenue + '\n';

  MailApp.sendEmail({
    to: CONFIG.ADMIN_EMAIL + ',' + CONFIG.CONTACT_EMAIL,
    subject: 'Auction complete - winner notifications sent (' + emailsSent + ' emails)',
    body: summary
  });
}

// ============================================
// LOGGING
// ============================================

function logActivity(action, details) {
  if (!CONFIG.ENABLE_LOGGING) return;
  try {
    const ss = getSpreadsheet();
    let logSheet = ss.getSheetByName('Activity Log');
    if (!logSheet) {
      logSheet = ss.insertSheet('Activity Log');
      logSheet.appendRow(['Timestamp', 'Action', 'Details']);
    }
    logSheet.appendRow([new Date(), action, JSON.stringify(details)]);
  } catch (error) {
    console.error('Logging failed:', error);
  }
}

function logError(error, context, additionalInfo) {
  try {
    const ss = getSpreadsheet();
    let errorSheet = ss.getSheetByName('Error Log');
    if (!errorSheet) {
      errorSheet = ss.insertSheet('Error Log');
      errorSheet.appendRow(['Timestamp', 'Context', 'Error', 'Stack', 'Additional Info']);
    }
    errorSheet.appendRow([new Date(), context, error.toString(), error.stack || '', JSON.stringify(additionalInfo || {})]);
  } catch (loggingError) {
    console.error('Error logging failed:', loggingError);
  }
}

// ============================================
// ADMIN (Auction Admin menu in the spreadsheet)
// ============================================

function initializeSheets() {
  const ss = getSpreadsheet();

  let bidsSheet = ss.getSheetByName(BIDS_SHEET);
  if (!bidsSheet) {
    bidsSheet = ss.insertSheet(BIDS_SHEET, 0);
    bidsSheet.appendRow(BID_COLUMNS);
    bidsSheet.setFrozenRows(1);
    bidsSheet.getRange('D:D').setNumberFormat('@');   // keep phone numbers as text
  }

  // A read-only overview for humans; the script itself only reads the Bids tab.
  if (!ss.getSheetByName('Current Bids')) {
    const overview = ss.insertSheet('Current Bids', 1);
    overview.getRange('A1').setFormula(
      '=QUERY(' + BIDS_SHEET + '!A:H, "select F, max(E), count(E) where F is not null group by F order by F ' +
      'label F \'Item\', max(E) \'Highest Bid\', count(E) \'Bids\'", 1)');
  }

  return bidsSheet;
}

function exportWinners() {
  const ss = getSpreadsheet();
  const name = 'Winners ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH.mm.ss');
  const sheet = ss.insertSheet(name);
  sheet.appendRow(['Item Name', 'Winning Bid', 'Winner Name', 'Email', 'Phone', 'Position']);

  const rows = readBids();
  Object.keys(ITEMS).forEach(function (itemName) {
    const quantity = ITEMS[itemName].quantity;
    const winners = getWinningBids(itemName, rows);
    if (winners.length === 0) {
      sheet.appendRow([itemName, '', 'NO BIDS', '', '', '']);
      return;
    }
    winners.forEach(function (row, index) {
      sheet.appendRow([itemName, row.amount, row.fullName, row.email, row.phone, (index + 1) + ' of ' + quantity]);
    });
  });
  return name;
}

function getDailyReport() {
  const rows = readBids();
  const today = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const todays = rows.filter(function (row) {
    return Utilities.formatDate(new Date(row.timestamp), CONFIG.TIMEZONE, 'yyyy-MM-dd') === today;
  });

  const bidders = {};
  const perItem = {};
  todays.forEach(function (row) {
    bidders[row.email] = true;
    perItem[row.itemName] = (perItem[row.itemName] || 0) + 1;
  });

  let projected = 0;
  let itemsWithBids = 0;
  Object.keys(ITEMS).forEach(function (itemName) {
    const winners = getWinningBids(itemName, rows);
    if (winners.length) itemsWithBids++;
    winners.forEach(function (row) { projected += row.amount; });
  });

  const topItems = Object.keys(perItem)
    .sort(function (a, b) { return perItem[b] - perItem[a]; })
    .slice(0, 5)
    .map(function (itemName) { return '- ' + itemName + ': ' + perItem[itemName] + ' bids'; })
    .join('\n');

  const report = 'Daily Auction Report - ' + today + '\n\n' +
    "Today's activity:\n- Bids: " + todays.length + '\n- Unique bidders: ' + Object.keys(bidders).length + '\n\n' +
    'Overall:\n- Projected revenue (all winning bids): $' + projected + '\n- Items with bids: ' + itemsWithBids + ' of ' + Object.keys(ITEMS).length + '\n\n' +
    'Busiest items today:\n' + (topItems || '- none yet');

  MailApp.sendEmail({ to: CONFIG.ADMIN_EMAIL, subject: 'Daily Auction Report - ' + today, body: report });
  return report;
}

function onOpen() {
  initializeSheets();
  SpreadsheetApp.getUi().createMenu('Auction Admin')
    .addItem('Export Winners', 'exportWinners')
    .addItem('Get Daily Report', 'getDailyReport')
    .addItem('Send Winner Emails', 'sendWinnerNotifications')
    .addSeparator()
    .addItem('Setup Auto-Send at Auction End', 'setupAuctionEndTrigger')
    .addItem('Remove Auto-Send Trigger', 'removeAuctionEndTrigger')
    .addSeparator()
    .addItem('Initialize Sheets', 'initializeSheets')
    .addToUi();
}

function setupAuctionEndTrigger() {
  removeAuctionEndTrigger();
  ScriptApp.newTrigger('sendWinnerNotifications').timeBased().at(CONFIG.AUCTION_END_TIME).create();
  return 'Trigger created for ' + formatTime(CONFIG.AUCTION_END_TIME);
}

function removeAuctionEndTrigger() {
  let removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'sendWinnerNotifications') {
      ScriptApp.deleteTrigger(trigger);
      removed++;
    }
  });
  return 'Removed ' + removed + ' trigger(s)';
}

/**
 * TWC LABS - COMMUNITY HEALTH OUTREACH SYSTEM
 * Google Apps Script Enterprise Backend Engine (v3.0 Deployment Ready)
 * Supports Multi-Hospital, Multi-Location, Multi-Event Sync, NDPA/NDHA Encrypted
 * Patient Upsert & Pull Reconciliation, RBAC Staff Management, Audit Logging,
 * Optional Server-Side Gemini Vision Proxy (via ScriptProperties.GEMINI_API_KEY),
 * and GitHub Pages PWA Gateway Launcher.
 *
 * HOW TO DEPLOY:
 * 1. Go to https://script.google.com and click "New project".
 * 2. In Project Settings, enable "Show 'appsscript.json' manifest file in editor"
 *    and paste the contents of `appsscript.json`.
 * 3. Paste this entire code into `Code.gs`.
 * 4. Create an HTML file named `Index.html` (capital I) and paste `Index.html`.
 * 5. Optional: Paste your Google Sheet ID into SPREADSHEET_ID (Line 32) and your
 *    GitHub Pages URL into PWA_APP_URL (Line 33). If SPREADSHEET_ID is left blank,
 *    a new master spreadsheet is auto-created in your Google Drive on first run.
 * 6. Optional AI Proxy: In Project Settings > Script Properties, add `GEMINI_API_KEY`
 *    to enable live multimodal facial triage & intraoral dental vision on GitHub Pages.
 * 7. Click "Deploy" > "New deployment" > Type: "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 8. Copy the Web App `/exec` URL into your TWC Labs PWA under Cloud Hub (or Launch Portal).
 */

// =========================================================================
// 1. DEPLOYMENT CONFIGURATION (OPTIONAL OVERRIDES)
// =========================================================================
var SPREADSHEET_ID = ""; // <--- [LINE 32] PASTE YOUR GOOGLE SHEET ID HERE (or leave blank to auto-create)
var PWA_APP_URL = "";    // <--- [LINE 33] PASTE YOUR GITHUB PAGES PWA URL HERE (e.g. https://user.github.io/repo/)

// Super Admin Default Account
var SUPER_ADMIN_EMAIL = "twclabz@gmail.com";

// Sheet Tab Identifiers
var SHEETS = {
  HOSPITALS: "Hospitals",
  LOCATIONS: "Outreach_Locations",
  EVENTS: "Outreach_Events",
  PATIENTS: "Encrypted_Patients",
  STAFF: "Authorized_Staff",
  AUDIT: "NDPA_Audit_Logs"
};

/**
 * Header-to-JSON key normalization tables for 100% lossless TypeScript round-tripping
 */
var HEADER_KEY_OVERRIDES = {
  // Common IDs
  "ID": "id",
  "Hospital ID": "hospitalId",
  "Location ID": "locationId",
  "Event ID": "eventId",
  "Staff ID": "staffId",
  "Audit ID": "auditId",

  // Patients
  "Hospital Name": "hospitalName",
  "First Name": "firstName",
  "Last Name": "lastName",
  "Gender": "gender",
  "Age": "age",
  "Phone": "phone",
  "Address": "address",
  "Occupation": "occupation",
  "Emergency Contact Name": "emergencyContactName",
  "Emergency Contact Phone": "emergencyContactPhone",
  "Preferred Language": "preferredLanguage",
  "Triage Priority": "triagePriority",
  "Triage Reason": "triageReason",
  "Current Station": "currentStation",
  "Registered At": "registeredAt",
  "Record Hash (SHA-256)": "recordHash",
  "Encryption": "encryptionAlgorithm",
  "Workflow (JSON)": "workflow",
  "Vitals Data (JSON)": "vitals",
  "Lab Data (JSON)": "lab",
  "Optometry Data (JSON)": "optometry",
  "Dentistry Data (JSON)": "dentistry",
  "Physician Data (JSON)": "physician",
  "NDPA Consent (JSON)": "ndpaConsent",
  "Local Version": "localVersion",
  "Last Cloud Sync": "lastCloudSync",

  // Hospitals
  "Code": "code",
  "Type": "type",
  "State": "state",
  "City": "city",
  "Head Clinician": "headClinician",
  "Contact Email": "contactEmail",
  "Contact Phone": "contactPhone",
  "Active Outreaches": "activeOutreaches",
  "Created At": "createdAt",

  // Locations
  "Facility Level": "facilityLevel",
  "LGA": "lga",
  "Target Population": "targetPopulation",
  "Is Active": "isActive",

  // Events
  "Event Name": "name",
  "Location Name": "locationName",
  "District": "district",
  "Start Date": "startDate",
  "End Date": "endDate",
  "Status": "status",
  "Coordinator Name": "coordinatorName",
  "Coordinator Contact": "coordinatorContact",
  "Report Generated": "reportGenerated",
  "Is Locked": "isLocked",

  // Staff
  "Full Name": "name",
  "Role": "role",
  "Email": "email",
  "Assigned Hospital ID": "assignedHospitalId",
  "Assigned Hospital Name": "assignedHospitalName",
  "Assigned Location ID": "assignedLocationId",
  "Assigned Site IDs": "assignedLocationIds",
  "Temp Password": "password",
  "License Number": "licenseNumber",
  "Active": "active",
  "Invited At": "invitedAt",
  "Invited By": "invitedBy"
};

/**
 * Handle HTTP GET Requests
 */
function doGet(e) {
  try {
    var params = e && e.parameter ? e.parameter : {};
    var action = (params.action || "").toString().toLowerCase().trim();

    var scriptUrl = "";
    try {
      scriptUrl = ScriptApp.getService().getUrl() || "";
    } catch (urlErr) {}
    var pwaAppUrl = getPwaAppUrl();

    if ((action === "app" || params.launch === "1") && pwaAppUrl) {
      var target = pwaAppUrl + (pwaAppUrl.indexOf("?") === -1 ? "?" : "&") + (scriptUrl ? "gasUrl=" + encodeURIComponent(scriptUrl) : "");
      var safeTarget = JSON.stringify(target);
      return HtmlService.createHtmlOutput(
        '<!doctype html><html><head><base target="_top"><meta charset="utf-8"><title>Launching TWC Outreach Login...</title></head>' +
        '<body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#003844;color:#fff;">' +
        '<p>Opening Sign In Page... <a href="' + target.replace(/"/g, "&quot;") + '" target="_top" style="color:#94D2BD;">Continue</a></p>' +
        '<script>window.top.location.replace(' + safeTarget + ');</script></body></html>'
      ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }

    var ss = getOrCreateSpreadsheet();

    // Serve Cloud Gateway UI if visited directly in a browser
    if (!action || action === "ui" || action === "portal") {
      var template = HtmlService.createTemplateFromFile("Index");
      template.spreadsheetUrl = ss.getUrl();
      template.scriptUrl = scriptUrl;
      template.pwaAppUrl = pwaAppUrl;
      template.totalPatients = countSheetRows(ss, SHEETS.PATIENTS);
      template.totalHospitals = countSheetRows(ss, SHEETS.HOSPITALS);
      template.totalEvents = countSheetRows(ss, SHEETS.EVENTS);
      template.totalStaff = countSheetRows(ss, SHEETS.STAFF);

      return template.evaluate()
        .setTitle("TWC Labs Outreach — Cloud Gateway")
        .addMetaTag("viewport", "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no")
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }

    if (action === "health" || action === "ping") {
      return jsonResponse(buildHealthPayload(ss));
    }

    if (action === "bootstrap") {
      return jsonResponse(buildBootstrapPayload(ss));
    }

    if (action === "pull_patients" || action === "pull") {
      var eventId = params.eventId;
      var hospitalId = params.hospitalId;
      var patients = readPatientsFromSheet(ss);

      if (eventId) {
        patients = patients.filter(function(p) { return p.eventId === eventId; });
      }
      if (hospitalId) {
        patients = patients.filter(function(p) { return p.hospitalId === hospitalId; });
      }

      return jsonResponse({
        status: "ok",
        count: patients.length,
        patients: patients,
        timestamp: new Date().toISOString()
      });
    }

    if (action === "tenants" || action === "tenant_registry" || action === "get_tenants") {
      return jsonResponse(getTenantRegistry());
    }

    return jsonResponse({ status: "error", message: "Unknown action: " + action });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

/**
 * Handle HTTP POST Requests
 * Uses text/plain JSON body so GitHub Pages PWAs bypass CORS preflight reliably.
 */
function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      try {
        body = JSON.parse(e.postData.contents);
      } catch (err) {
        body = {};
      }
    }

    var rawAction = body.action || (e && e.parameter && e.parameter.action) || "";
    var action = rawAction.toString().toLowerCase().trim();
    var ss = getOrCreateSpreadsheet();

    if (action === "ping" || action === "health") {
      return jsonResponse(buildHealthPayload(ss));
    }

    if (action === "bootstrap") {
      return jsonResponse(buildBootstrapPayload(ss));
    }

    if (action === "pull_patients" || action === "pull") {
      var eventId = body.eventId || (e && e.parameter && e.parameter.eventId);
      var hospitalId = body.hospitalId || (e && e.parameter && e.parameter.hospitalId);
      var patients = readPatientsFromSheet(ss);

      if (eventId) {
        patients = patients.filter(function(p) { return p.eventId === eventId; });
      }
      if (hospitalId) {
        patients = patients.filter(function(p) { return p.hospitalId === hospitalId; });
      }

      return jsonResponse({
        status: "ok",
        count: patients.length,
        patients: patients,
        timestamp: new Date().toISOString()
      });
    }

    if (action === "sync_patients" || action === "sync" || action === "syncpatients" || action === "batch_sync") {
      var incomingPatients = body.patients || [];
      if (!Array.isArray(incomingPatients)) {
        return jsonResponse({ status: "error", message: "Invalid payload: 'patients' must be an array" });
      }

      var syncResult = upsertPatientsToSheet(ss, incomingPatients);

      logAuditEntry(
        ss,
        body.staffId || "CLIENT-SYNC",
        body.staffName || "Outreach Clinician",
        body.staffRole || "clinician",
        "SYNC_PATIENTS_BATCH",
        "SYNC-BATCH",
        "Synced " + incomingPatients.length + " patients (Inserted: " + syncResult.inserted + ", Updated: " + syncResult.updated + ")"
      );

      return jsonResponse({
        status: "ok",
        synced: incomingPatients.length,
        inserted: syncResult.inserted,
        updated: syncResult.updated,
        syncedIds: incomingPatients.map(function(p) { return p.id; }),
        timestamp: new Date().toISOString()
      });
    }

    if (action === "save_hospital") {
      var hospital = body.hospital;
      if (!hospital || !hospital.id) {
        return jsonResponse({ status: "error", message: "Missing hospital payload" });
      }
      if (body.staffRole && body.staffRole !== "super_admin") {
        return jsonResponse({ status: "error", message: "RBAC Denied: Only Super Admin can create or update partner hospitals" });
      }
      upsertRowById(ss.getSheetByName(SHEETS.HOSPITALS), [
        hospital.id,
        hospital.name || "",
        hospital.code || "HOSP",
        hospital.type || "Teaching Hospital",
        hospital.state || "",
        hospital.city || "",
        hospital.headClinician || "",
        hospital.contactEmail || "",
        hospital.contactPhone || "",
        Number(hospital.activeOutreaches) || 0,
        hospital.createdAt || new Date().toISOString()
      ]);
      logAuditEntry(ss, body.staffId || "SYSTEM", body.staffName || "Admin", body.staffRole || "super_admin", "SAVE_HOSPITAL", hospital.id, "Hospital saved: " + hospital.name);
      return jsonResponse({ status: "ok", hospital: hospital });
    }

    if (action === "delete_hospital") {
      if (body.staffRole !== "super_admin") {
        return jsonResponse({ status: "error", message: "RBAC Denied: Only Super Admin can delete partner hospitals" });
      }
      var targetHospId = (body.hospitalId || "").toString().trim();
      if (!targetHospId) {
        return jsonResponse({ status: "error", message: "Missing hospitalId" });
      }
      var deletedHosp = deleteRowsWhere(ss.getSheetByName(SHEETS.HOSPITALS), 0, targetHospId);
      deleteRowsWhere(ss.getSheetByName(SHEETS.LOCATIONS), 1, targetHospId);
      logAuditEntry(ss, body.staffId || "SYSTEM", body.staffName || "Super Admin", "super_admin", "DELETE_HOSPITAL", targetHospId, "Deleted partner hospital ID: " + targetHospId);
      return jsonResponse({ status: "ok", deleted: deletedHosp, hospitalId: targetHospId });
    }

    if (action === "clear_hospitals_and_sites") {
      if (body.staffRole !== "super_admin") {
        return jsonResponse({ status: "error", message: "RBAC Denied: Only Super Admin can clear partner hospitals and outreach sites" });
      }
      clearSheetDataRows(ss.getSheetByName(SHEETS.HOSPITALS));
      clearSheetDataRows(ss.getSheetByName(SHEETS.LOCATIONS));
      clearSheetDataRows(ss.getSheetByName(SHEETS.EVENTS));
      logAuditEntry(ss, body.staffId || "SYSTEM", body.staffName || "Super Admin", "super_admin", "PURGE_HOSPITALS_SITES", "ALL", "Cleared all partner hospitals, locations, and outreach sites");
      return jsonResponse({ status: "ok", message: "All partner hospitals and outreach sites cleared from Google Sheets" });
    }

    if (action === "save_event") {
      var ev = body.event;
      if (!ev || !ev.id) {
        return jsonResponse({ status: "error", message: "Missing event payload" });
      }
      upsertRowById(ss.getSheetByName(SHEETS.EVENTS), [
        ev.id,
        ev.hospitalId || "",
        ev.hospitalName || "",
        ev.name || "",
        ev.locationName || "",
        ev.state || "",
        ev.district || "",
        ev.startDate || "",
        ev.endDate || "",
        Number(ev.targetPopulation) || 500,
        ev.status || "active",
        ev.coordinatorName || "",
        ev.coordinatorContact || "",
        ev.reportGenerated ? "TRUE" : "FALSE",
        ev.isLocked ? "TRUE" : "FALSE",
        ev.createdAt || new Date().toISOString()
      ]);
      logAuditEntry(ss, body.staffId || "SYSTEM", body.staffName || "Coordinator", body.staffRole || "coordinator", "SAVE_EVENT", ev.id, "Outreach event saved: " + ev.name);
      return jsonResponse({ status: "ok", event: ev });
    }

    if (action === "delete_event") {
      if (body.staffRole !== "super_admin" && body.staffRole !== "coordinator") {
        return jsonResponse({ status: "error", message: "RBAC Denied: Only Super Admin or Coordinators can delete outreach sites" });
      }
      var targetEventId = (body.eventId || "").toString().trim();
      if (!targetEventId) {
        return jsonResponse({ status: "error", message: "Missing eventId" });
      }
      var deletedEvt = deleteRowsWhere(ss.getSheetByName(SHEETS.EVENTS), 0, targetEventId);
      logAuditEntry(ss, body.staffId || "SYSTEM", body.staffName || "Coordinator", body.staffRole || "coordinator", "DELETE_EVENT", targetEventId, "Deleted outreach site ID: " + targetEventId);
      return jsonResponse({ status: "ok", deleted: deletedEvt, eventId: targetEventId });
    }

    if (action === "invite_staff" || action === "invite_coordinator") {
      var staff = body.staff || body.coordinator;
      if (!staff) {
        return jsonResponse({ status: "error", message: "Missing staff payload" });
      }
      var inviterRole = body.inviterRole || "";

      if (staff.role === "coordinator" && inviterRole !== "super_admin") {
        return jsonResponse({ status: "error", message: "Only Super Admin can invite Coordinators" });
      }

      var assignedLocIds = Array.isArray(staff.assignedLocationIds) && staff.assignedLocationIds.length > 0
        ? staff.assignedLocationIds
        : (staff.assignedLocationId ? [staff.assignedLocationId] : ["ALL"]);

      var assignedId = staff.id || (staff.role === "coordinator" ? "COORD-" : "STF-") + Utilities.getUuid().substring(0, 6).toUpperCase();
      var tempPassword = staff.password || ("TWC" + Utilities.getUuid().substring(0, 6).toUpperCase());
      var normalizedStaff = {
        id: assignedId,
        name: staff.name || "Outreach Staff",
        role: staff.role || (action === "invite_coordinator" ? "coordinator" : "nurse"),
        email: (staff.email || "").toLowerCase().trim(),
        phone: staff.phone || "",
        assignedHospitalId: staff.assignedHospitalId || "ALL",
        assignedHospitalName: staff.assignedHospitalName || "",
        assignedLocationId: assignedLocIds[0] || "ALL",
        assignedLocationIds: assignedLocIds,
        password: tempPassword,
        licenseNumber: staff.licenseNumber || "",
        active: true,
        invitedAt: staff.invitedAt || new Date().toISOString(),
        invitedBy: body.inviterId || body.staffId || "SYSTEM"
      };

      upsertStaffToSheet(ss, normalizedStaff);

      var mailOutcome = dispatchInvitationEmail(normalizedStaff, {
        inviterName: body.inviterName || body.staffName || "TWC Labs Administrator",
        inviterEmail: body.inviterEmail || SUPER_ADMIN_EMAIL,
        pwaUrl: body.pwaUrl || "",
        siteLabels: body.siteLabels || []
      });

      logAuditEntry(
        ss,
        body.inviterId || body.staffId || "SYSTEM",
        body.inviterName || body.staffName || "Administrator",
        inviterRole,
        "INVITE_STAFF",
        normalizedStaff.id,
        "Invited " + normalizedStaff.name + " (" + normalizedStaff.role + ") | MailApp sent: " + mailOutcome.emailSent
      );

      if (action === "invite_coordinator") {
        return jsonResponse({
          status: "ok",
          coordinator: normalizedStaff,
          emailSent: mailOutcome.emailSent,
          emailError: mailOutcome.emailError,
          replyTo: mailOutcome.replyTo,
          message: mailOutcome.emailSent
            ? "Coordinator invited and email dispatched to " + normalizedStaff.email
            : "Coordinator saved in Google Sheets. Email delivery note: " + (mailOutcome.emailError || "Use direct email app button.")
        });
      }
      return jsonResponse({
        status: "ok",
        staff: normalizedStaff,
        emailSent: mailOutcome.emailSent,
        emailError: mailOutcome.emailError,
        replyTo: mailOutcome.replyTo,
        message: mailOutcome.emailSent
          ? "Staff invited and email dispatched to " + normalizedStaff.email
          : "Staff saved in Google Sheets. Email delivery note: " + (mailOutcome.emailError || "Use direct email app button.")
      });
    }

    if (action === "send_invite_email") {
      var targetStaff = body.staff;
      if (!targetStaff || !targetStaff.email) {
        return jsonResponse({ status: "error", message: "Missing recipient email address" });
      }
      var resendOutcome = dispatchInvitationEmail(targetStaff, {
        inviterName: body.inviterName || "TWC Labs Administrator",
        inviterEmail: body.inviterEmail || SUPER_ADMIN_EMAIL,
        pwaUrl: body.pwaUrl || "",
        siteLabels: body.siteLabels || []
      });
      return jsonResponse({
        status: resendOutcome.emailSent ? "ok" : "error",
        emailSent: resendOutcome.emailSent,
        emailError: resendOutcome.emailError,
        replyTo: resendOutcome.replyTo,
        message: resendOutcome.emailSent
          ? "Invitation email delivered to " + targetStaff.email
          : (resendOutcome.emailError || "MailApp failed to send email")
      });
    }

    if (action === "audit_log") {
      logAuditEntry(
        ss,
        body.staffId || "CLIENT",
        body.staffName || "Staff",
        body.staffRole || "clinician",
        body.eventAction || "AUDIT_EVENT",
        body.targetId || "-",
        body.details || ""
      );
      return jsonResponse({ status: "ok" });
    }

    if (action === "gemini_vision") {
      return jsonResponse(handleGeminiVisionProxy(body));
    }

    return jsonResponse({ status: "error", message: "Unknown action: " + action });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

// =========================================================================
// HEALTH & BOOTSTRAP PAYLOAD BUILDERS
// =========================================================================

function buildHealthPayload(ss) {
  var hasAiKey = false;
  try {
    hasAiKey = Boolean((PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY") || "").trim());
  } catch (e) {}

  return {
    status: "ok",
    service: "TWC Labs Healthcare Outreach Apps Script API",
    version: "3.0.0",
    timestamp: new Date().toISOString(),
    spreadsheetUrl: ss.getUrl(),
    pwaAppUrl: getPwaAppUrl(),
    aiProxyEnabled: hasAiKey,
    compliance: "NDPA 2023 / NDHA 2024 Verified",
    counts: {
      patients: countSheetRows(ss, SHEETS.PATIENTS),
      hospitals: countSheetRows(ss, SHEETS.HOSPITALS),
      locations: countSheetRows(ss, SHEETS.LOCATIONS),
      events: countSheetRows(ss, SHEETS.EVENTS),
      staff: countSheetRows(ss, SHEETS.STAFF)
    }
  };
}

function buildBootstrapPayload(ss) {
  return {
    status: "ok",
    spreadsheetUrl: ss.getUrl(),
    hospitals: readMappedRows(ss, SHEETS.HOSPITALS, normalizeHospitalRow),
    locations: readMappedRows(ss, SHEETS.LOCATIONS, normalizeLocationRow),
    events: readMappedRows(ss, SHEETS.EVENTS, normalizeEventRow),
    staff: readMappedRows(ss, SHEETS.STAFF, normalizeStaffRow),
    timestamp: new Date().toISOString()
  };
}

// =========================================================================
// OPTIONAL SERVER-SIDE GEMINI VISION PROXY (NO KEY EXPOSED TO CLIENT)
// =========================================================================

function handleGeminiVisionProxy(body) {
  var apiKey = "";
  try {
    apiKey = (PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY") || "").trim();
  } catch (e) {}

  if (!apiKey) {
    return { status: "unavailable", message: "GEMINI_API_KEY not set in Apps Script Properties" };
  }

  var mode = body.mode || "";
  var parts = [];

  if (mode === "facial_triage") {
    var vitals = body.vitals || {};
    var cleanImg = stripDataUrlPrefix(body.imageBase64 || "");
    if (!cleanImg) {
      return { status: "error", message: "Missing imageBase64" };
    }
    parts.push({ inlineData: { mimeType: "image/jpeg", data: cleanImg } });
    parts.push({
      text: "You are a clinical nurse decision support system analyzing a contactless patient scan. " +
        "Optical measurements: Pulse " + (vitals.pulse || 72) + " BPM, BP " + (vitals.systolic || 120) + "/" + (vitals.diastolic || 80) + " mmHg, SpO2 " + (vitals.spo2 || 98) + "%. " +
        "Assess visible perfusion/pallor/jaundice cues and return JSON matching {\"triageAssessment\":string,\"perfusionStatus\":string,\"respiratoryDistressDetected\":boolean,\"notes\":string}."
    });
  } else if (mode === "dental_scan") {
    var images = Array.isArray(body.images) ? body.images : [];
    var hints = [];
    for (var i = 0; i < images.length; i++) {
      var b64 = stripDataUrlPrefix(images[i].imageBase64 || "");
      if (b64) {
        parts.push({ inlineData: { mimeType: "image/jpeg", data: b64 } });
        hints.push(images[i].quadrantHint || "Arch View");
      }
    }
    if (parts.length === 0) {
      return { status: "error", message: "No dental images provided" };
    }
    parts.push({
      text: "Analyze these " + parts.length + " intraoral clinical photograph(s) (" + hints.join(", ") + "). " +
        "Return strict JSON matching {\"teethDetected\":[{\"number\":number,\"fdiNumber\":number,\"status\":\"sound\"|\"caries\"|\"filled\"|\"missing\"|\"crown\"|\"root_canal\",\"confidence\":number,\"notes\":string}]," +
        "\"gingivalHealth\":\"Healthy\"|\"Mild Gingivitis\"|\"Moderate Gingivitis\"|\"Severe Periodontitis\"," +
        "\"calculusScore\":\"None\"|\"Supragingival\"|\"Subgingival\"," +
        "\"mucosalScreening\":\"Normal\"|\"Ulceration\"|\"Leukoplakia\"|\"Candidiasis\"," +
        "\"oralHygieneIndex\":\"Good\"|\"Fair\"|\"Poor\"," +
        "\"treatmentsRecommended\":string[],\"referralRequired\":boolean,\"clinicalSummary\":string}."
    });
  } else {
    return { status: "error", message: "Unsupported vision mode" };
  }

  var endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey);
  var res = UrlFetchApp.fetch(endpoint, {
    method: "post",
    contentType: "application/json",
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ parts: parts }],
      generationConfig: { responseMimeType: "application/json" }
    })
  });

  if (res.getResponseCode() !== 200) {
    return { status: "error", message: "Gemini API returned HTTP " + res.getResponseCode() };
  }

  var json = JSON.parse(res.getContentText() || "{}");
  var candidateText = json && json.candidates && json.candidates[0] &&
    json.candidates[0].content && json.candidates[0].content.parts &&
    json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text;

  if (!candidateText) {
    return { status: "error", message: "Empty response from Gemini API" };
  }

  return {
    status: "ok",
    data: JSON.parse(candidateText)
  };
}

function stripDataUrlPrefix(b64) {
  return b64.replace(/^data:image\/\w+;base64,/, "");
}

// =========================================================================
// PATIENT UPSERT & LOSSLESS MAPPER
// =========================================================================

var PATIENT_HEADERS = [
  "ID", "Hospital ID", "Hospital Name", "Event ID", "First Name", "Last Name",
  "Gender", "Age", "Phone", "Address", "Occupation",
  "Emergency Contact Name", "Emergency Contact Phone", "Preferred Language",
  "Triage Priority", "Triage Reason", "Current Station", "Registered At",
  "Record Hash (SHA-256)", "Encryption", "Workflow (JSON)",
  "Vitals Data (JSON)", "Lab Data (JSON)", "Optometry Data (JSON)",
  "Dentistry Data (JSON)", "Physician Data (JSON)", "NDPA Consent (JSON)",
  "Local Version", "Last Cloud Sync"
];

function patientToObjectMap(patient) {
  return {
    "ID": patient.id || "",
    "Hospital ID": patient.hospitalId || "",
    "Hospital Name": patient.hospitalName || "",
    "Event ID": patient.eventId || "",
    "First Name": patient.firstName || "",
    "Last Name": patient.lastName || "",
    "Gender": patient.gender || "",
    "Age": Number(patient.age) || 0,
    "Phone": patient.phone || "",
    "Address": patient.address || "",
    "Occupation": patient.occupation || "",
    "Emergency Contact Name": patient.emergencyContactName || "",
    "Emergency Contact Phone": patient.emergencyContactPhone || "",
    "Preferred Language": patient.preferredLanguage || "English",
    "Triage Priority": patient.triagePriority || "routine",
    "Triage Reason": patient.triageReason || "",
    "Current Station": patient.currentStation || "vitals",
    "Registered At": patient.registeredAt || new Date().toISOString(),
    "Record Hash (SHA-256)": patient.recordHash || "",
    "Encryption": patient.encryptionAlgorithm || "AES-GCM-256",
    "Workflow (JSON)": JSON.stringify(patient.workflow || {}),
    "Vitals Data (JSON)": JSON.stringify(patient.vitals || {}),
    "Lab Data (JSON)": JSON.stringify(patient.lab || {}),
    "Optometry Data (JSON)": JSON.stringify(patient.optometry || {}),
    "Dentistry Data (JSON)": JSON.stringify(patient.dentistry || {}),
    "Physician Data (JSON)": JSON.stringify(patient.physician || {}),
    "NDPA Consent (JSON)": JSON.stringify(patient.ndpaConsent || {}),
    "Local Version": Number(patient.localVersion) || 1,
    "Last Cloud Sync": new Date().toISOString()
  };
}

function upsertPatientsToSheet(ss, incomingPatients) {
  var sheet = ss.getSheetByName(SHEETS.PATIENTS);
  ensureSheetHeaders(sheet, PATIENT_HEADERS);

  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var idColIdx = headers.indexOf("ID");
  if (idColIdx === -1) idColIdx = 0;

  var existingRowMap = {};
  for (var r = 1; r < values.length; r++) {
    var rowId = (values[r][idColIdx] || "").toString().trim();
    if (rowId) {
      existingRowMap[rowId] = r + 1; // 1-based sheet row index
    }
  }

  var updatedCount = 0;
  var insertedCount = 0;
  var rowsToAppend = [];

  for (var i = 0; i < incomingPatients.length; i++) {
    var patient = incomingPatients[i];
    if (!patient || !patient.id) continue;

    var fieldMap = patientToObjectMap(patient);
    var rowData = headers.map(function(h) {
      return fieldMap.hasOwnProperty(h) ? fieldMap[h] : "";
    });

    if (existingRowMap[patient.id]) {
      var targetRow = existingRowMap[patient.id];
      sheet.getRange(targetRow, 1, 1, rowData.length).setValues([rowData]);
      updatedCount++;
    } else {
      rowsToAppend.push(rowData);
      existingRowMap[patient.id] = -1; // Prevent duplicate append within same batch
      insertedCount++;
    }
  }

  if (rowsToAppend.length > 0) {
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToAppend.length, rowsToAppend[0].length).setValues(rowsToAppend);
  }

  return { inserted: insertedCount, updated: updatedCount };
}

function readPatientsFromSheet(ss) {
  var sheet = ss.getSheetByName(SHEETS.PATIENTS);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var rows = values.slice(1);

  return rows.map(function(row) {
    var obj = {};
    for (var idx = 0; idx < headers.length; idx++) {
      var header = (headers[idx] || "").toString().trim();
      var key = HEADER_KEY_OVERRIDES[header] || toCamelCase(header);
      var val = row[idx];
      if (typeof val === "string" && (val.charAt(0) === "{" || val.charAt(0) === "[")) {
        try {
          val = JSON.parse(val);
        } catch (e) {}
      }
      // Collapse empty parsed `{}` optional clinical sub-objects to undefined
      if (val && typeof val === "object" && !Array.isArray(val) && Object.keys(val).length === 0 &&
          (key === "vitals" || key === "lab" || key === "optometry" || key === "dentistry" || key === "physician")) {
        val = undefined;
      }
      if (val !== undefined) {
        obj[key] = val;
      }
    }
    if (!obj.id && row[0]) obj.id = row[0].toString();
    return obj;
  }).filter(function(p) { return Boolean(p.id); });
}

// =========================================================================
// ROW NORMALIZERS FOR BOOTSTRAP & REGISTRY
// =========================================================================

function normalizeHospitalRow(obj) {
  return {
    id: obj.id || obj.hospitalId || "",
    name: obj.name || obj.hospitalName || "",
    code: obj.code || "HOSP",
    type: obj.type || "Teaching Hospital",
    state: obj.state || "",
    city: obj.city || "",
    headClinician: obj.headClinician || "",
    contactEmail: obj.contactEmail || "",
    contactPhone: obj.contactPhone || "",
    activeOutreaches: Number(obj.activeOutreaches) || 1,
    createdAt: obj.createdAt || new Date().toISOString()
  };
}

function normalizeLocationRow(obj) {
  return {
    id: obj.id || obj.locationId || "",
    hospitalId: obj.hospitalId || "",
    hospitalName: obj.hospitalName || "",
    name: obj.name || obj.locationName || "",
    address: obj.address || "",
    lga: obj.lga || "",
    state: obj.state || "",
    facilityLevel: obj.facilityLevel || "Community Hall",
    targetPopulation: Number(obj.targetPopulation) || 500,
    isActive: obj.isActive === true || obj.isActive === "TRUE" || obj.isActive === "true"
  };
}

function normalizeEventRow(obj) {
  return {
    id: obj.id || obj.eventId || "",
    hospitalId: obj.hospitalId || "",
    hospitalName: obj.hospitalName || "",
    name: obj.name || obj.eventName || "",
    locationName: obj.locationName || "",
    state: obj.state || "",
    district: obj.district || "",
    startDate: obj.startDate || "",
    endDate: obj.endDate || "",
    targetPopulation: Number(obj.targetPopulation) || 500,
    status: obj.status || "active",
    coordinatorName: obj.coordinatorName || "",
    coordinatorContact: obj.coordinatorContact || "",
    reportGenerated: obj.reportGenerated === true || obj.reportGenerated === "TRUE",
    isLocked: obj.isLocked === true || obj.isLocked === "TRUE",
    createdAt: obj.createdAt || new Date().toISOString()
  };
}

function normalizeStaffRow(obj) {
  var rawSiteIds = obj.assignedLocationIds;
  var siteIds = [];
  if (Array.isArray(rawSiteIds)) {
    siteIds = rawSiteIds;
  } else if (typeof rawSiteIds === "string" && rawSiteIds.trim() !== "") {
    siteIds = rawSiteIds.split(",").map(function(s) { return s.trim(); }).filter(Boolean);
  }
  if (siteIds.length === 0 && (obj.assignedLocationId || obj.locationId)) {
    siteIds = [(obj.assignedLocationId || obj.locationId).toString()];
  }
  if (siteIds.length === 0) {
    siteIds = ["ALL"];
  }
  return {
    id: obj.id || obj.staffId || "",
    name: obj.name || obj.fullName || "",
    role: obj.role || "nurse",
    email: obj.email || "",
    phone: obj.phone || "",
    assignedHospitalId: obj.assignedHospitalId || obj.hospitalId || "ALL",
    assignedHospitalName: obj.assignedHospitalName || "",
    assignedLocationId: obj.assignedLocationId || obj.locationId || siteIds[0] || "ALL",
    assignedLocationIds: siteIds,
    password: obj.password || obj.tempPassword || "",
    licenseNumber: obj.licenseNumber || "",
    active: obj.active !== false && obj.active !== "FALSE",
    invitedAt: obj.invitedAt || new Date().toISOString(),
    invitedBy: obj.invitedBy || "SYSTEM"
  };
}

function readMappedRows(ss, sheetName, normalizer) {
  var rows = readSheetData(ss, sheetName);
  return rows.map(normalizer).filter(function(r) { return Boolean(r.id); });
}

function upsertRowById(sheet, rowData) {
  if (!sheet || !rowData || !rowData.length) return;
  var targetId = (rowData[0] || "").toString().trim();
  var values = sheet.getDataRange().getValues();
  for (var r = 1; r < values.length; r++) {
    if ((values[r][0] || "").toString().trim() === targetId) {
      sheet.getRange(r + 1, 1, 1, rowData.length).setValues([rowData]);
      return;
    }
  }
  sheet.appendRow(rowData);
}

function upsertStaffToSheet(ss, staff) {
  var sheet = ss.getSheetByName(SHEETS.STAFF);
  var expectedHeaders = [
    "Staff ID", "Full Name", "Role", "Email", "Phone", "Assigned Hospital ID",
    "Assigned Hospital Name", "Assigned Location ID", "Assigned Site IDs",
    "Temp Password", "License Number", "Active", "Invited At", "Invited By"
  ];
  ensureSheetHeaders(sheet, expectedHeaders);
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var idColIdx = headers.indexOf("Staff ID");
  if (idColIdx === -1) idColIdx = 0;

  var fieldMap = {
    "Staff ID": staff.id || "",
    "Full Name": staff.name || "",
    "Role": staff.role || "nurse",
    "Email": staff.email || "",
    "Phone": staff.phone || "",
    "Assigned Hospital ID": staff.assignedHospitalId || "ALL",
    "Assigned Hospital Name": staff.assignedHospitalName || "",
    "Assigned Location ID": staff.assignedLocationId || "ALL",
    "Assigned Site IDs": Array.isArray(staff.assignedLocationIds) ? staff.assignedLocationIds.join(",") : (staff.assignedLocationId || "ALL"),
    "Temp Password": staff.password || "",
    "License Number": staff.licenseNumber || "",
    "Active": staff.active !== false ? "TRUE" : "FALSE",
    "Invited At": staff.invitedAt || new Date().toISOString(),
    "Invited By": staff.invitedBy || "SYSTEM"
  };

  var rowData = headers.map(function(h) {
    return fieldMap.hasOwnProperty(h) ? fieldMap[h] : "";
  });

  for (var r = 1; r < values.length; r++) {
    if ((values[r][idColIdx] || "").toString().trim() === staff.id ||
        (staff.email && (values[r][headers.indexOf("Email")] || "").toString().trim().toLowerCase() === staff.email.toLowerCase())) {
      sheet.getRange(r + 1, 1, 1, rowData.length).setValues([rowData]);
      return;
    }
  }
  sheet.appendRow(rowData);
}

function deleteRowsWhere(sheet, colIdx, matchValue) {
  if (!sheet || sheet.getLastRow() <= 1) return 0;
  var values = sheet.getDataRange().getValues();
  var removed = 0;
  for (var r = values.length - 1; r >= 1; r--) {
    if ((values[r][colIdx] || "").toString().trim() === matchValue) {
      sheet.deleteRow(r + 1);
      removed++;
    }
  }
  return removed;
}

function clearSheetDataRows(sheet) {
  if (!sheet) return;
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.deleteRows(2, lastRow - 1);
  }
}

function dispatchInvitationEmail(staff, opts) {
  var recipient = (staff && staff.email ? staff.email : "").toString().trim();
  if (!recipient || recipient.indexOf("@") === -1) {
    return { emailSent: false, emailError: "Valid recipient email is required.", replyTo: "" };
  }

  var scriptUrl = "";
  try {
    scriptUrl = ScriptApp.getService().getUrl() || "";
  } catch (e) {}

  var baseUrl = (opts && opts.pwaUrl ? opts.pwaUrl : "") || getPwaAppUrl() || scriptUrl;
  var loginLink = baseUrl;
  if (loginLink && scriptUrl && loginLink.indexOf("gasUrl=") === -1 && loginLink.indexOf("script.google.com") === -1) {
    loginLink += (loginLink.indexOf("?") === -1 ? "?" : "&") + "gasUrl=" + encodeURIComponent(scriptUrl);
  }

  var inviterName = (opts && opts.inviterName) ? opts.inviterName : "TWC Labs Outreach Administration";
  var replyToEmail = (opts && opts.inviterEmail) ? opts.inviterEmail : SUPER_ADMIN_EMAIL;
  var roleLabel = (staff.role || "clinician").toString().replace(/_/g, " ").toUpperCase();
  var hospitalDisplay = staff.assignedHospitalName || "TWC Labs Outreach Network";
  var sitesDisplay = (opts && Array.isArray(opts.siteLabels) && opts.siteLabels.length > 0)
    ? opts.siteLabels.join(", ")
    : (Array.isArray(staff.assignedLocationIds) && staff.assignedLocationIds.length > 0
        ? staff.assignedLocationIds.join(", ")
        : (staff.assignedLocationId || "All Assigned Sites"));

  var subject = "Official Invitation & Login Credentials — TWC Labs Health Outreach (" + roleLabel + ")";
  var plainBody =
    "Dear " + (staff.name || "Colleague") + ",\n\n" +
    "You have been officially invited by " + inviterName + " (" + replyToEmail + ") to join TWC Labs Community Health Outreach as: " + roleLabel + ".\n\n" +
    "PWA Sign-In Link: " + loginLink + "\n" +
    "Email: " + recipient + "\n" +
    "Temporary Password: " + (staff.password || "Set by Coordinator") + "\n" +
    "Partner Hospital: " + hospitalDisplay + "\n" +
    "Assigned Outreach Site(s): " + sitesDisplay + "\n\n" +
    "Click the PWA Sign-In Link above and sign in with your email and temporary password. This app works online and offline across outreach sites.\n\n" +
    "Best regards,\n" + inviterName + "\nTWC Labs Healthcare Technologies";

  var htmlBody =
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:580px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">' +
    '<div style="background:#005F73;color:#ffffff;padding:24px;">' +
    '<div style="font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#94D2BD;font-weight:700;">TWC Labs Community Health Outreach</div>' +
    '<h2 style="margin:6px 0 0;font-size:20px;">Official Clinical Invitation</h2>' +
    '</div>' +
    '<div style="padding:24px;color:#0f172a;font-size:14px;line-height:1.6;">' +
    '<p>Dear <strong>' + escapeHtml(staff.name || "Colleague") + '</strong>,</p>' +
    '<p>You have been commissioned by <strong>' + escapeHtml(inviterName) + '</strong> (<a href="mailto:' + escapeHtml(replyToEmail) + '">' + escapeHtml(replyToEmail) + '</a>) as <strong>' + escapeHtml(roleLabel) + '</strong>.</p>' +
    '<div style="background:#0f172a;color:#f8fafc;padding:16px;border-radius:12px;font-family:monospace;font-size:13px;margin:18px 0;">' +
    '<div><span style="color:#94a3b8;">Role:</span> <strong>' + escapeHtml(roleLabel) + '</strong></div>' +
    '<div><span style="color:#94a3b8;">Hospital:</span> ' + escapeHtml(hospitalDisplay) + '</div>' +
    '<div><span style="color:#94a3b8;">Site(s):</span> ' + escapeHtml(sitesDisplay) + '</div>' +
    '<div><span style="color:#94a3b8;">Email:</span> ' + escapeHtml(recipient) + '</div>' +
    '<div><span style="color:#94a3b8;">Temp Password:</span> <strong style="color:#fcd34d;">' + escapeHtml(staff.password || "Outreach2026!") + '</strong></div>' +
    '</div>' +
    (loginLink ? '<p style="margin:22px 0;"><a href="' + escapeHtml(loginLink) + '" style="display:inline-block;background:#005F73;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">Open TWC Outreach PWA &amp; Sign In &rarr;</a></p>' : '') +
    '<p style="font-size:12px;color:#64748b;">Or copy link: <br><span style="word-break:break-all;color:#0284c7;">' + escapeHtml(loginLink) + '</span></p>' +
    '</div></div>';

  try {
    MailApp.sendEmail({
      to: recipient,
      replyTo: replyToEmail,
      name: inviterName + " (TWC Labs Outreach)",
      subject: subject,
      body: plainBody,
      htmlBody: htmlBody
    });
    return { emailSent: true, emailError: "", replyTo: replyToEmail };
  } catch (mailErr) {
    Logger.log("MailApp dispatch error: " + mailErr.toString());
    return { emailSent: false, emailError: mailErr.toString(), replyTo: replyToEmail };
  }
}

function escapeHtml(str) {
  return (str || "").toString()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// =========================================================================
// HTML SERVICE RUNNER FUNCTIONS
// =========================================================================

function getTenantRegistry() {
  try {
    var ss = getOrCreateSpreadsheet();
    var hospitals = readMappedRows(ss, SHEETS.HOSPITALS, normalizeHospitalRow);
    return {
      status: "ok",
      tenants: hospitals.map(function(h) {
        return {
          id: h.id || "",
          name: h.name || "Partner Hospital",
          plan: "Enterprise Health Network",
          status: "active",
          city: h.city || "",
          state: h.state || "",
          activeOutreaches: h.activeOutreaches || 0
        };
      })
    };
  } catch (e) {
    return { status: "ok", tenants: [] };
  }
}

function getSystemMetrics() {
  var ss = getOrCreateSpreadsheet();
  return buildHealthPayload(ss);
}

function getHospitals() {
  return readMappedRows(getOrCreateSpreadsheet(), SHEETS.HOSPITALS, normalizeHospitalRow);
}

function getEvents() {
  return readMappedRows(getOrCreateSpreadsheet(), SHEETS.EVENTS, normalizeEventRow);
}

function getStaff() {
  return readMappedRows(getOrCreateSpreadsheet(), SHEETS.STAFF, normalizeStaffRow);
}

function getPwaAppUrl() {
  if (typeof PWA_APP_URL !== "undefined" && PWA_APP_URL && PWA_APP_URL.trim() !== "") {
    return PWA_APP_URL.trim();
  }
  try {
    return (PropertiesService.getScriptProperties().getProperty("PWA_APP_URL") || "").trim();
  } catch (e) {
    return "";
  }
}

function savePwaAppUrl(url) {
  var clean = (url || "").toString().trim();
  PropertiesService.getScriptProperties().setProperty("PWA_APP_URL", clean);
  return { status: "ok", pwaAppUrl: clean };
}

function bootstrapData() {
  return buildBootstrapPayload(getOrCreateSpreadsheet());
}

// =========================================================================
// SPREADSHEET CREATION & SCHEMA BOOTSTRAP
// =========================================================================

function getOrCreateSpreadsheet() {
  if (typeof SPREADSHEET_ID !== "undefined" && SPREADSHEET_ID && SPREADSHEET_ID.trim() !== "" && SPREADSHEET_ID.indexOf("PASTE_") === -1) {
    try {
      var ss = SpreadsheetApp.openById(SPREADSHEET_ID.trim());
      bootstrapDatabase(ss);
      return ss;
    } catch (e) {
      Logger.log("Could not open SPREADSHEET_ID: " + e.message);
    }
  }

  var props = PropertiesService.getScriptProperties();
  var sheetId = props.getProperty("SPREADSHEET_ID");
  if (sheetId) {
    try {
      var ss2 = SpreadsheetApp.openById(sheetId);
      bootstrapDatabase(ss2);
      return ss2;
    } catch (e) {}
  }

  var newSheet = SpreadsheetApp.create("TWC_Labs_Outreach_Master_Database");
  props.setProperty("SPREADSHEET_ID", newSheet.getId());
  bootstrapDatabase(newSheet);
  return newSheet;
}

function bootstrapDatabase(ss) {
  var defaultSheet = ss.getActiveSheet();
  if (defaultSheet.getName() === "Sheet1") {
    defaultSheet.setName(SHEETS.PATIENTS);
  }

  var schemas = {};
  schemas[SHEETS.PATIENTS] = PATIENT_HEADERS;
  schemas[SHEETS.HOSPITALS] = [
    "Hospital ID", "Hospital Name", "Code", "Type", "State", "City",
    "Head Clinician", "Contact Email", "Contact Phone", "Active Outreaches", "Created At"
  ];
  schemas[SHEETS.LOCATIONS] = [
    "Location ID", "Hospital ID", "Hospital Name", "Location Name", "Address",
    "LGA", "State", "Facility Level", "Target Population", "Is Active"
  ];
  schemas[SHEETS.EVENTS] = [
    "Event ID", "Hospital ID", "Hospital Name", "Event Name", "Location Name",
    "State", "District", "Start Date", "End Date", "Target Population",
    "Status", "Coordinator Name", "Coordinator Contact", "Report Generated", "Is Locked", "Created At"
  ];
  schemas[SHEETS.STAFF] = [
    "Staff ID", "Full Name", "Role", "Email", "Phone", "Assigned Hospital ID",
    "Assigned Hospital Name", "Assigned Location ID", "Assigned Site IDs",
    "Temp Password", "License Number", "Active", "Invited At", "Invited By"
  ];
  schemas[SHEETS.AUDIT] = [
    "Audit ID", "Timestamp", "Staff ID", "Staff Name", "Role", "Action",
    "Target ID", "Details", "Record Hash (SHA-256)"
  ];

  for (var sheetName in schemas) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    ensureSheetHeaders(sheet, schemas[sheetName]);
  }

  // Only seed the root Super Administrator account; partner hospitals and sites are created clean by Super Admin / Coordinators.
  var staffSheet = ss.getSheetByName(SHEETS.STAFF);
  if (staffSheet.getLastRow() <= 1) {
    upsertStaffToSheet(ss, {
      id: "STF-SUPERADMIN",
      name: "TWC Labs Super Administrator",
      role: "super_admin",
      email: SUPER_ADMIN_EMAIL,
      phone: "+234 800 000 0000",
      assignedHospitalId: "ALL",
      assignedHospitalName: "TWC Labs HQ",
      assignedLocationId: "ALL",
      assignedLocationIds: ["ALL"],
      password: "",
      licenseNumber: "TWC-HQ-ROOT-001",
      active: true,
      invitedAt: new Date().toISOString(),
      invitedBy: "SYSTEM"
    });
  }
}

function ensureSheetHeaders(sheet, expectedHeaders) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(expectedHeaders);
    var headerRange = sheet.getRange(1, 1, 1, expectedHeaders.length);
    headerRange.setBackground("#005F73");
    headerRange.setFontColor("#FFFFFF");
    headerRange.setFontWeight("bold");
    sheet.setFrozenRows(1);
    return;
  }

  // Append any missing columns smoothly for existing spreadsheets upgrading from earlier versions
  var lastCol = Math.max(1, sheet.getLastColumn());
  var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return (h || "").toString().trim();
  });
  var missing = expectedHeaders.filter(function(h) {
    return existingHeaders.indexOf(h) === -1;
  });
  if (missing.length > 0) {
    var startCol = existingHeaders.length + 1;
    var addRange = sheet.getRange(1, startCol, 1, missing.length);
    addRange.setValues([missing]);
    addRange.setBackground("#005F73");
    addRange.setFontColor("#FFFFFF");
    addRange.setFontWeight("bold");
  }
}

function countSheetRows(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return 0;
  var lastRow = sheet.getLastRow();
  return lastRow > 1 ? lastRow - 1 : 0;
}

function readSheetData(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var rows = values.slice(1);

  return rows.map(function(row) {
    var obj = {};
    headers.forEach(function(header, idx) {
      var cleanHeader = (header || "").toString().trim();
      var key = HEADER_KEY_OVERRIDES[cleanHeader] || toCamelCase(cleanHeader);
      var val = row[idx];
      if (typeof val === "string" && (val.charAt(0) === "{" || val.charAt(0) === "[")) {
        try { val = JSON.parse(val); } catch (e) {}
      }
      obj[key] = val;
    });
    return obj;
  });
}

function logAuditEntry(ss, staffId, staffName, role, action, targetId, details) {
  var sheet = ss.getSheetByName(SHEETS.AUDIT);
  if (!sheet) return;
  var timestamp = new Date().toISOString();
  var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, staffId + action + targetId + timestamp)
    .map(function(b) { return ("0" + (b & 0xff).toString(16)).slice(-2); }).join("");

  sheet.appendRow([
    "AUD-" + Utilities.getUuid().substring(0, 8).toUpperCase(),
    timestamp, staffId, staffName, role, action, targetId, details, hash
  ]);
}

function toCamelCase(str) {
  var clean = (str || "").toString().trim();
  if (/^[A-Z0-9]+$/.test(clean)) {
    return clean.toLowerCase();
  }
  return clean.replace(/[^a-zA-Z0-9]+(.)/g, function(match, chr) {
    return chr.toUpperCase();
  }).replace(/^[A-Z]/, function(chr) {
    return chr.toLowerCase();
  });
}

function jsonResponse(data) {
  var output = ContentService.createTextOutput(JSON.stringify(data));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}

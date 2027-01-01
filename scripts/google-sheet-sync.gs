/**
 * Google Apps Script for the "كارت قبس" review spreadsheet.
 *
 * Paste this file into the spreadsheet's bound Apps Script project
 * (Extensions > Apps Script), set the script properties once, then run
 * setupSheetSync() manually one time to authorize it and install the
 * installable onChange trigger.
 *
 * Required script properties:
 *   GITHUB_TOKEN  Fine-grained PAT with "Contents: read and write"
 *                 access to the qabas-card repository (repository_dispatch
 *                 needs contents write permission).
 *   GITHUB_OWNER  e.g. RamezKhaled77
 *   GITHUB_REPO   e.g. qabas-card
 *
 * Optional:
 *   GITHUB_EVENT_TYPE  defaults to "sheet-updated"
 */

var GITHUB_EVENT_TYPE_DEFAULT = "sheet-updated";

function setupSheetSync(token, owner, repo) {
  var props = PropertiesService.getScriptProperties();

  if (token && owner && repo) {
    props.setProperties(
      {
        GITHUB_TOKEN: token,
        GITHUB_OWNER: owner,
        GITHUB_REPO: repo,
      },
      true,
    );
  }

  var missing = ["GITHUB_TOKEN", "GITHUB_OWNER", "GITHUB_REPO"].filter(
    function (key) {
      return !props.getProperty(key);
    },
  );
  if (missing.length > 0) {
    throw new Error("Missing script property/properties: " + missing.join(", "));
  }

  // Remove older copies so we never dispatch the workflow twice per edit.
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === "onSheetChange") {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  ScriptApp.newTrigger("onSheetChange")
    .forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet())
    .onChange()
    .create();

  console.log("Installed onChange trigger for onSheetChange.");
}

/**
 * Installable onChange trigger handler. Runs for cell edits as well as
 * row/column/sheet and other spreadsheet changes, and asks GitHub Actions
 * to rebuild data/cards.json from the latest Sheet contents.
 */
function onSheetChange(e) {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty("GITHUB_TOKEN");
  var owner = props.getProperty("GITHUB_OWNER");
  var repo = props.getProperty("GITHUB_REPO");
  var eventType =
    props.getProperty("GITHUB_EVENT_TYPE") || GITHUB_EVENT_TYPE_DEFAULT;

  if (!token || !owner || !repo) {
    console.error(
      "Sheet sync is not configured. Run setupSheetSync(token, owner, repo) once.",
    );
    return;
  }

  var changeType = e && e.changeType ? String(e.changeType) : "UNKNOWN";
  var url =
    "https://api.github.com/repos/" +
    encodeURIComponent(owner) +
    "/" +
    encodeURIComponent(repo) +
    "/dispatches";

  var response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    payload: JSON.stringify({
      event_type: eventType,
      client_payload: {
        source: "google-sheets",
        changeType: changeType,
        changedAt: new Date().toISOString(),
      },
    }),
    muteHttpExceptions: true,
  });

  var code = response.getResponseCode();
  if (code < 200 || code >= 300) {
    console.error(
      "Failed to dispatch sheet sync (HTTP " + code + "): " +
        response.getContentText(),
    );
    return;
  }

  console.log("Dispatched sheet sync (" + changeType + ", HTTP " + code + ").");
}

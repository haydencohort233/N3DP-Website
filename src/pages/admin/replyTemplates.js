// src/pages/admin/replyTemplates.js — canned replies for quote requests.
// Edit the wording here. {item} becomes " for <product name>" (or nothing). {name}, {id}, {price}, {days} and {qty} are filled in.
// "status" is what the quote is set to after you send it (leave it out to keep the status).

const SIGN_OFF = "\n\nThanks,\nNashville3DPrints\nnashville3dprints.com";

const REPLY_TEMPLATES = [
  {
    key: "price",
    label: "Send a price",
    needsPrice: true,
    status: "quoted",
    subject: "Your 3D printing quote #{id}",
    body:
      "Hi {name},\n\nThanks for your request{item}. We can print {qty} for {price} total, " +
      "ready in about {days} days.\n\nReply to this email to approve it and we'll get started. " +
      "We'll send a payment link once you confirm." + SIGN_OFF,
  },
  {
    key: "info",
    label: "Ask for details",
    status: "contacted",
    subject: "A few questions about your quote #{id}",
    body:
      "Hi {name},\n\nThanks for your request{item}. Before we can price it, could you send:\n\n" +
      "- Rough measurements (length × width × height)\n- A photo or two, if you have them\n" +
      "- Any color or strength needs\n\nJust reply to this email with the details." + SIGN_OFF,
  },
  {
    key: "decline",
    label: "Decline",
    status: "declined",
    subject: "About your quote #{id}",
    body:
      "Hi {name},\n\nThanks for thinking of us{item}. Unfortunately it isn't a job we can print well " +
      "with our setup, so we'd rather not take it on than give you a part that disappoints.\n\n" +
      "Sorry we couldn't help this time." + SIGN_OFF,
  },
];

export default REPLY_TEMPLATES;

/** Fill {placeholders}; unknown ones are left as typed so you can spot them. */
export function fillTemplate(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (values[k] != null ? String(values[k]) : m));
}

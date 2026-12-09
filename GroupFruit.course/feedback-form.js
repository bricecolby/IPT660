const feedbackDialog = document.querySelector("#feedback-dialog");
const feedbackForm = document.querySelector("#feedback-form");
const feedbackFormMessage = document.querySelector("#feedback-form-message");

function setConditionalField(selectId, fieldId, inputId) {
  const select = document.querySelector(`#${selectId}`);
  const field = document.querySelector(`#${fieldId}`);
  const input = document.querySelector(`#${inputId}`);
  const isOther = select.value === "other";
  field.hidden = !isOther;
  input.required = isOther;
  if (!isOther) input.value = "";
}

function updateFeedbackFormConditions() {
  setConditionalField("feedback-type", "other-type-field", "other-feedback-type");
  setConditionalField("course-area", "other-area-field", "other-course-area");
}

document.querySelectorAll("[data-open-feedback]").forEach((button) => {
  button.addEventListener("click", () => feedbackDialog.showModal());
});

document.querySelectorAll("[data-close-feedback]").forEach((button) => {
  button.addEventListener("click", () => feedbackDialog.close());
});

feedbackDialog.addEventListener("click", (event) => {
  if (event.target === feedbackDialog) feedbackDialog.close();
});

document.querySelector("#feedback-type").addEventListener("change", updateFeedbackFormConditions);
document.querySelector("#course-area").addEventListener("change", updateFeedbackFormConditions);

feedbackForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  feedbackFormMessage.hidden = true;
  const submitButton = feedbackForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = "Sending…";

  const values = new FormData(feedbackForm);
  const payload = Object.fromEntries(values.entries());
  Object.keys(payload).forEach((key) => {
    if (typeof payload[key] === "string") payload[key] = payload[key].trim();
  });

  try {
    const response = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Feedback could not be sent. Please try again.");

    feedbackForm.reset();
    updateFeedbackFormConditions();
    feedbackFormMessage.textContent = "Thank you. Your feedback has been sent.";
    feedbackFormMessage.className = "form-message success";
    feedbackFormMessage.hidden = false;
    window.setTimeout(() => feedbackDialog.close(), 1800);
  } catch (error) {
    feedbackFormMessage.textContent = error.message;
    feedbackFormMessage.className = "form-message error";
    feedbackFormMessage.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Send feedback";
  }
});

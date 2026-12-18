const form = document.querySelector("#approve");
const input = document.querySelector("#email");
const feedback = document.querySelector("#status");
const list = document.querySelector("#emails");
const dialog = document.querySelector("dialog");
const target = dialog.querySelector("strong");
const confirmButton = document.querySelector("#confirm");

function show(message, error = false) {
  feedback.textContent = message;
  feedback.classList.toggle("error", error);
}

async function access(change) {
  const response = await fetch("/api/admin/access", change && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not update access. Reload to check.");
  return result;
}

async function refresh() {
  const { emails } = await access();
  list.replaceChildren(...emails.map(email => {
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = email;
    const revoke = document.createElement("button");
    revoke.textContent = "Revoke";
    revoke.className = "secondary";
    revoke.setAttribute("aria-label", "Revoke access for " + email);
    revoke.onclick = () => {
      target.textContent = email;
      dialog.showModal();
    };
    item.append(label, revoke);
    return item;
  }));
  document.querySelector("#empty").hidden = emails.length !== 0;
}

async function change(email, action) {
  input.disabled = true;
  for (const button of document.querySelectorAll("main button")) button.disabled = true;
  show("Saving…");
  try {
    await access({ email, action, request_id: crypto.randomUUID(), confirm: action === "revoke" });
    await refresh();
    if (action === "approve") form.reset();
    show(action === "approve" ? "Account approved." : "Access revoked.");
  } catch (error) {
    show(error.message, true);
  } finally {
    input.disabled = false;
    for (const button of document.querySelectorAll("main button")) button.disabled = false;
    input.focus();
  }
}

form.onsubmit = event => {
  event.preventDefault();
  change(input.value, "approve");
};
document.querySelector("#cancel").onclick = () => dialog.close();
confirmButton.onclick = () => {
  dialog.close();
  change(target.textContent, "revoke");
};
refresh().then(() => { form.querySelector("button").disabled = false; })
  .catch(error => show(error.message, true));

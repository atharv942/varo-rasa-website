document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('adminLoginForm');
  const message = document.getElementById('msg');
  if (!form || !message) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    message.textContent = 'Signing in...';
    message.className = 'status-msg';
    try {
      const payload = Object.fromEntries(new FormData(form).entries());
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Login failed.');
      message.textContent = 'Login successful. Opening dashboard...';
      window.location.replace('/admin.html');
    } catch (error) {
      message.textContent = error.message || 'Unable to sign in. Please try again.';
      message.className = 'status-msg error';
      submit.disabled = false;
    }
  });
});
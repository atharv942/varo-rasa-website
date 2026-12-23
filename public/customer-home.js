document.addEventListener('DOMContentLoaded', () => {
  const logoutButton = document.getElementById('customerLogoutBtn');
  if (!logoutButton) return;

  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = 'Logging out...';
    try {
      const response = await fetch('/api/customer/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Logout failed.');
      window.location.replace('/customer-login.html');
    } catch (error) {
      logoutButton.disabled = false;
      logoutButton.textContent = 'Logout';
      alert(error.message || 'Unable to logout. Please try again.');
    }
  });
});
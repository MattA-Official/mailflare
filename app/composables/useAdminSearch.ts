// The admin search box in the top bar: filters the admin menu and the settings on the open page.
// It lives across admin pages, like upstream's admin layout state.
export const useAdminSearch = () => useState('admin-search', () => '')

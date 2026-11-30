// Conexão pública com o Supabase.
// A chave "anon" é feita para ficar no cliente; quem protege os dados é o
// RLS no banco (cada usuário só lê e escreve a própria linha).
export const CLOUD = {
  url: 'https://roetajqtyyxkwzdbejlw.supabase.co',
  anonKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJvZXRhanF0eXl4a3d6ZGJlamx3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5OTI3NjYsImV4cCI6MjExMTU2ODc2Nn0.dFd2qB2ZUSgFYio4UCr6f2J1wVYYeNNoGVoJ3UDqXv8',
  table: 'finance_data',
  // Conta única do app. O formulário pede só a senha.
  loginEmail: 'aickwagner@gmail.com',
};

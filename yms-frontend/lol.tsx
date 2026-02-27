import { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import type { UserDto } from './types';

// Define the shape of the context
interface AuthContextValue {
  user: UserDto | null;        // Holds current user info
  loading: boolean;            // Tracks loading state
  setUser: (user: UserDto | null) => void; // Function to update user state
}

// Create the Context
const AuthContext = createContext<AuthContextValue | null>(null);

// Provider component: manages state and provides it globally
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);  // Local state for user
  const [loading, setLoading] = useState<boolean>(true);   // Local state for loading

  // Fetch user data on mount (simulated here)
  useEffect(() => {
    const fetchUser = async () => {
      try {
        const fetchedUser = await Promise.resolve<UserDto | null>(null); // Simulated fetch
        setUser(fetchedUser);
      } finally {
        setLoading(false); // Ensure loading state is updated
      }
    };
    fetchUser();
  }, []);

  // Memoize context value to prevent unnecessary re-renders
  const value = useMemo(() => ({ user, loading, setUser }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Custom hook: for consuming global auth state safely
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}


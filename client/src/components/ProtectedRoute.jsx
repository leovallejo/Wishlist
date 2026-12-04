import { useAuth } from '@clerk/clerk-react';
import { useNavigate } from 'react-router-dom';

export default function ProtectedRoute({ children }) {
  const { isSignedIn } = useAuth();
  const navigate = useNavigate();

  if (!isSignedIn) {
    navigate('/auth');
    return null;
  }

  return children;
}

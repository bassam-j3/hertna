import React, { createContext, useContext, useState, useEffect } from 'react';
import { AuthService, UserProfile } from '../services/authService';

interface AuthContextType {
  currentUser: UserProfile | null;
  isLoading: boolean;
  login: (user: UserProfile) => void;
  logout: () => Promise<void>;
  setIsLoginModalOpen: (isOpen: boolean) => void;
  isLoginModalOpen: boolean;
  selectedLocation: string;
  setSelectedLocation: (location: string) => void;
}

// إنشاء سياق المصادقة (AuthContext) لمشاركة بيانات المستخدم الحالي في كل أجزاء التطبيق بدون الحاجة لتمريرها كـ Props
const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState('دمشق - حي الروضة');

  useEffect(() => {
    // عند بداية تحميل التطبيق: إتاحة كوكي CSRF قبل المصادقة، ثم جرّب
    // استعادة الجلسة من كوكيز HttpOnly إن وُجدت ولو غير منتهية الصلاحية.
    const initAuth = async () => {
      // إخلاء أي رمز تراثي متبّقٍ من W02 (localStorage) — W03 لا يقرأه.
      try {
        localStorage.removeItem('haretna_token');
      } catch {
        // ignore
      }
      try {
        await AuthService.fetchCsrf();
      } catch (error) {
        console.warn('CSRF handshake unavailable', error);
      }
      try {
        const profile = await AuthService.getProfile();
        setCurrentUser({ ...profile, isLoggedIn: true });
      } catch {
        // كوكي الوصول منتهية (15 دقيقة) لكن التحديث حي: جدد الجلسة
        // واستعد الهوية من الاستجابة — لا تُضيّع المستخدم مجدداً.
        try {
          const session = await AuthService.refresh();
          setCurrentUser({ ...session.user, isLoggedIn: true });
        } catch {
          // لا جلسة حية ولا تحديث: التطبيق يفتح كزائر.
        }
      }
      setIsLoading(false);
    };
    initAuth();

    // الاستماع لحدث انتهاء صلاحية الجلسة (401 Unauthorized) وتسجيل خروج المستخدم تلقائياً
    const handleUnauthorized = () => {
      setCurrentUser(null);
    };
    window.addEventListener('auth-unauthorized', handleUnauthorized);

    return () => {
      window.removeEventListener('auth-unauthorized', handleUnauthorized);
    };
  }, []);

  const login = (user: UserProfile) => {
    setCurrentUser(user);
    setIsLoginModalOpen(false);
  };

  // الخروج بلا انتظار يُضيّع الطلب على التنقل؛ الخادم يُبطِل العائلة
  // حتى بكوكي التحديث وحده، فيُصفّى الجهاز فعلاً لا شكلاً فقط.
  const logout = async () => {
    try {
      await AuthService.logout();
    } catch (error) {
      console.warn('Logout request failed', error);
    }
    try {
      localStorage.removeItem('haretna_token');
    } catch {
      // ignore
    }
    setCurrentUser(null);
  };

  return (
    <AuthContext.Provider value={{ currentUser, isLoading, login, logout, isLoginModalOpen, setIsLoginModalOpen, selectedLocation, setSelectedLocation }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

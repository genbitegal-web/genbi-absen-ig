import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { LogOut, User as UserIcon, KeyRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ChangePasswordModal } from './ChangePasswordModal';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (!user) return null;

  return (
    <>
      <nav className="bg-[#0d0d0d] border-b border-zinc-800 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-blue-600 rounded flex items-center justify-center font-bold text-xs mr-3 text-white">BI</div>
              <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">
                PRESENSI GENBI TEGAL
              </h1>
            </div>
            <div className="flex items-center space-x-2 sm:space-x-3">
              <div className="hidden sm:flex items-center text-sm text-zinc-300">
                {user.facePhotoUrl ? (
                  <img src={user.facePhotoUrl} alt={user.name} className="w-6 h-6 rounded-full object-cover border border-emerald-500/60 mr-2" />
                ) : (
                  <UserIcon className="w-4 h-4 mr-2 text-zinc-400" />
                )}
                <span className="font-medium mr-1.5">{user.name}</span>
                {user.role === 'STUDENT' && (
                  user.faceEnrolled ? (
                    <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20 font-medium mr-1">
                      Face ID ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 font-medium mr-1">
                      Belum Face ID
                    </span>
                  )
                )}
                <span className="mx-2 text-zinc-700">|</span>
                <span className="text-zinc-500">{user.campus}</span>
              </div>
              <button
                onClick={() => setShowPasswordModal(true)}
                className="inline-flex items-center justify-center px-3 py-2 border border-zinc-700 text-xs sm:text-sm font-medium rounded-lg text-zinc-300 bg-zinc-800/80 hover:bg-zinc-700 hover:text-white transition-colors"
                title="Ganti Password"
              >
                <KeyRound className="w-4 h-4 sm:mr-1.5 text-amber-400" />
                <span className="hidden sm:inline">Ganti Password</span>
              </button>
              <button
                onClick={handleLogout}
                className="inline-flex items-center justify-center px-3 sm:px-4 py-2 border border-red-900/50 text-xs sm:text-sm font-medium rounded-lg text-red-400 bg-red-900/20 hover:bg-red-900/40 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 focus:ring-offset-[#0d0d0d]"
              >
                <LogOut className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      <ChangePasswordModal 
        isOpen={showPasswordModal} 
        onClose={() => setShowPasswordModal(false)} 
      />
    </>
  );
}

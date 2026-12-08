import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { changeCurrentUserPassword } from '@/services/authService';
import { formatBackendError } from '@/lib/firebase';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export function ChangePasswordModal({ open, onClose }: ChangePasswordModalProps) {
  const { user } = useAuth();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
  };

  const handleClose = () => {
    if (submitting) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user?.email) {
      setError('Không xác định được email tài khoản hiện tại.');
      return;
    }
    if (!currentPassword) {
      setError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Xác nhận mật khẩu mới không khớp.');
      return;
    }

    setSubmitting(true);
    try {
      await changeCurrentUserPassword(user.email, currentPassword, newPassword);
      toast.success('Đổi mật khẩu thành công', 'Mật khẩu mới đã được áp dụng ngay lập tức.');
      resetForm();
      onClose();
    } catch (err) {
      setError(formatBackendError(err, 'Không thể đổi mật khẩu.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Đổi mật khẩu"
      subtitle="Xác thực mật khẩu hiện tại trước khi cập nhật"
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
            Mật khẩu hiện tại
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            placeholder="Nhập mật khẩu hiện tại"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white focus:ring-2 focus:ring-[#0878F9]/20"
            required
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
            Mật khẩu mới
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            placeholder="Tối thiểu 6 ký tự"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white focus:ring-2 focus:ring-[#0878F9]/20"
            required
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold text-[#17243A]">
            Nhập lại mật khẩu mới
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            placeholder="Xác nhận mật khẩu mới"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white focus:ring-2 focus:ring-[#0878F9]/20"
            required
          />
        </div>

        <button
          type="button"
          onClick={() => setShowPasswords((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0878F9]"
        >
          {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {showPasswords ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        </button>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-500/25 transition hover:opacity-95 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            Lưu mật khẩu
          </button>
        </div>
      </form>
    </Modal>
  );
}

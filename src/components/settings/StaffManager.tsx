import React, { useCallback, useEffect, useState } from 'react';
import {
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  Mail,
  Shield,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { TableRowsSkeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { formatBackendError } from '@/lib/firebase';
import {
  createStaffAccount,
  fetchStaffList,
  sendStaffPasswordResetEmail,
  updateStaffAccount,
} from '@/services/settingsService';
import type { Profile, UserRole } from '@/types/database';
import { formatVnDateTime } from '@/utils/date';
import { formatRoleLabel } from '@/utils/format';
import { cn } from '@/utils/cn';

export function StaffManager() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [staff, setStaff] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  // Create Staff Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('staff');

  // Edit Staff Modal
  const [editing, setEditing] = useState<Profile | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('staff');
  const [editActive, setEditActive] = useState(true);

  // Send Password Reset Modal
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);

  const [saving, setSaving] = useState(false);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchStaffList();
      setStaff(list);
    } catch (err) {
      toast.error('Không thể tải danh sách nhân viên', formatBackendError(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 6) {
      toast.warning(
        'Thiếu thông tin',
        'Vui lòng nhập đầy đủ họ tên, email và mật khẩu (>= 6 ký tự).'
      );
      return;
    }

    setSaving(true);
    try {
      await createStaffAccount({
        full_name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        username: newUsername.trim().toLowerCase(),
        password: newPassword,
        role: newRole,
      });
      toast.success('Đã tạo tài khoản nhân viên', newName.trim());
      setCreateOpen(false);
      setNewName('');
      setNewEmail('');
      setNewUsername('');
      setNewPassword('');
      setNewRole('staff');
      await loadStaff();
    } catch (err) {
      toast.error('Không thể tạo tài khoản', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (p: Profile) => {
    setEditing(p);
    setEditName(p.full_name);
    setEditUsername(p.username ?? '');
    setEditRole(p.role);
    setEditActive(p.is_active);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editName.trim()) return;
    setSaving(true);
    try {
      await updateStaffAccount({
        profile_id: editing.id,
        full_name: editName.trim(),
        username: editUsername.trim().toLowerCase(),
        role: editRole,
        is_active: editActive,
      });
      toast.success('Đã cập nhật hồ sơ nhân viên', editName.trim());
      setEditing(null);
      await loadStaff();
    } catch (err) {
      toast.error('Không thể cập nhật nhân viên', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleQuickLockToggle = async (p: Profile) => {
    try {
      await updateStaffAccount({
        profile_id: p.id,
        full_name: p.full_name,
        username: p.username ?? '',
        role: p.role,
        is_active: !p.is_active,
      });
      toast.success(
        p.is_active ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản',
        p.full_name
      );
      await loadStaff();
    } catch (err) {
      toast.error('Không thể đổi trạng thái tài khoản', formatBackendError(err));
    }
  };

  const handleSendResetEmail = async () => {
    if (!resetTarget || !resetTarget.email) return;
    setSaving(true);
    try {
      await sendStaffPasswordResetEmail(resetTarget.email, resetTarget.full_name);
      toast.success(
        'Đã gửi email đặt lại mật khẩu',
        `Liên kết đổi mật khẩu Firebase Auth đã gửi tới ${resetTarget.email}.`
      );
      setResetTarget(null);
    } catch (err) {
      toast.error('Không thể gửi email đặt lại mật khẩu', formatBackendError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#17243A]">Quản lý nhân viên & Phân quyền</h2>
          <p className="text-xs text-slate-500">
            Phân quyền Admin / Staff được thực thi nghiêm ngặt tại tầng Firebase Cloud Firestore Rules
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-electric-gradient px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#0878F9]/25 hover:opacity-95"
        >
          <UserPlus className="h-4 w-4" />
          Thêm nhân viên
        </button>
      </div>

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="space-y-2.5">
          {staff.map((member) => {
            const isSelf = member.user_id === currentUser?.uid;
            return (
              <div
                key={member.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-extrabold text-white',
                      member.role === 'admin' ? 'bg-navy-gradient' : 'bg-electric-gradient'
                    )}
                  >
                    {member.full_name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-extrabold text-[#17243A]">
                        {member.full_name}
                        {isSelf && (
                          <span className="ml-1 text-xs font-semibold text-[#0878F9]">(Bạn)</span>
                        )}
                      </p>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
                          member.role === 'admin'
                            ? 'bg-navy-gradient text-[#5BC0FF]'
                            : 'bg-blue-50 text-[#0878F9]'
                        )}
                      >
                        {member.role === 'admin' ? (
                          <Shield className="h-3 w-3" />
                        ) : (
                          <UserCheck className="h-3 w-3" />
                        )}
                        {formatRoleLabel(member.role)}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[11px] font-bold',
                          member.is_active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        )}
                      >
                        {member.is_active ? 'Đang hoạt động' : 'Đã khóa'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {member.email || '—'}
                      {member.username ? ` • @${member.username}` : ''}
                      {' • Tạo ngày '}
                      {formatVnDateTime(member.created_at)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(member)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0878F9] hover:bg-blue-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetTarget(member)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-[#0878F9] hover:text-[#0878F9]"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Đặt lại MK
                  </button>
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => void handleQuickLockToggle(member)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold',
                        member.is_active
                          ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      )}
                    >
                      {member.is_active ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Khóa
                        </>
                      ) : (
                        <>
                          <LockOpen className="h-3.5 w-3.5" />
                          Mở khóa
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Staff Modal */}
      <Modal
        open={createOpen}
        onClose={() => (saving ? undefined : setCreateOpen(false))}
        title="Thêm tài khoản nhân viên"
        subtitle="Tạo tài khoản trực tiếp trên Firebase Auth & Cloud Firestore"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-sm font-semibold text-[#17243A]">
              Họ và tên <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nguyễn Văn A"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-semibold text-[#17243A]">
              Email đăng nhập <span className="text-rose-600">*</span>
            </label>
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="nhanvien1@pldetailing.vn"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-semibold text-[#17243A]">
                Tên đăng nhập ngắn
              </label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="nhanvien1"
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold text-[#17243A]">Vai trò</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              >
                <option value="staff">Nhân viên (Staff)</option>
                <option value="admin">Quản trị viên (Admin)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-semibold text-[#17243A]">
              Mật khẩu ban đầu <span className="text-rose-600">*</span>
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Tạo tài khoản
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Staff Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => (saving ? undefined : setEditing(null))}
        title="Chỉnh sửa thông tin nhân viên"
        subtitle={editing?.email || ''}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-semibold text-[#17243A]">Họ và tên</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-semibold text-[#17243A]">Tên đăng nhập</label>
              <input
                type="text"
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold text-[#17243A]">Vai trò</label>
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as UserRole)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 py-2.5 text-[#17243A] outline-none focus:border-[#0878F9] focus:bg-white"
              >
                <option value="staff">Nhân viên (Staff)</option>
                <option value="admin">Quản trị viên (Admin)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl bg-[#F4F7FC] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={editActive}
              onChange={(e) => setEditActive(e.target.checked)}
              className="h-5 w-5 accent-[#0878F9]"
            />
            <span className="text-sm font-semibold text-[#17243A]">Tài khoản đang hoạt động</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditing(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu thay đổi
            </button>
          </div>
        </form>
      </Modal>

      {/* Send Password Reset Email Modal (Firebase Auth official flow) */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => (saving ? undefined : setResetTarget(null))}
        title="Gửi liên kết đặt lại mật khẩu"
        subtitle={resetTarget ? `${resetTarget.full_name} (${resetTarget.email || ''})` : ''}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl bg-[#F4F7FC] p-4 text-sm text-slate-700">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#0878F9]" />
            <p className="leading-relaxed">
              Firebase Auth sẽ gửi email chứa liên kết bảo mật để{' '}
              <strong>{resetTarget?.full_name}</strong> tự thiết lập mật khẩu mới cho tài khoản{' '}
              <strong>{resetTarget?.email}</strong>.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setResetTarget(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSendResetEmail()}
              className="inline-flex items-center gap-2 rounded-xl bg-electric-gradient px-5 py-2.5 text-sm font-bold text-white"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Gửi email đặt lại MK
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

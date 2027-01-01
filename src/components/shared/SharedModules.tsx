import { useState, useEffect, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Send, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { db } from '../../lib/firebase';
import {
  PROFILE_IMAGE_ACCEPT,
  SUPABASE_BUCKETS,
  deleteSupabaseObject,
  requestSignedDownloadUrl,
  startSupabaseDirectUpload,
  validateProfileImageFile,
  type SupabaseBucketName,
} from '../../lib/supabaseStorage';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, Input, Label, Select, Textarea, SectionHeader, EmptyState, StatusText } from '../ui/Primitives';
import { formatShortDate } from '../../lib/utils';
import type { Announcement, AppNotification, LanguageCode, Message } from '../../types/lms';

export function ProfileSettingsView() {
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(profile?.preferredLanguage || 'en');
  const [saving, setSaving] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setPhone(profile?.phone || '');
    setBio(profile?.bio || '');
    setPreferredLanguage(profile?.preferredLanguage || 'en');
  }, [profile]);

  useEffect(() => {
    let activeFlag = true;
    if (profile?.photoBucket && profile?.photoPath) {
      void requestSignedDownloadUrl({
        bucket: profile.photoBucket as SupabaseBucketName,
        objectPath: profile.photoPath,
      })
        .then((url) => {
          if (activeFlag) setPhotoUrl(url);
        })
        .catch(() => {
          if (activeFlag) setPhotoUrl('');
        });
    } else {
      setPhotoUrl('');
    }
    return () => {
      activeFlag = false;
    };
  }, [profile?.photoBucket, profile?.photoPath]);

  const handlePhotoUpload = async (file: File | null) => {
    if (!file || !firebaseUser) return;
    const validation = validateProfileImageFile(file);
    if (!validation.ok) {
      toast.error(validation.error || 'Invalid image file.');
      return;
    }
    setPhotoUploading(true);
    const prevBucket = profile?.photoBucket as SupabaseBucketName | undefined;
    const prevPath = profile?.photoPath;
    let uploadedBucket: SupabaseBucketName | undefined;
    let uploadedPath: string | undefined;
    try {
      const uploaded = await startSupabaseDirectUpload({
        bucket: SUPABASE_BUCKETS.profileImages,
        file,
        contentType: validation.contentType || file.type,
      }).promise;
      uploadedBucket = uploaded.bucket;
      uploadedPath = uploaded.objectPath;
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        photoBucket: uploaded.bucket,
        photoPath: uploaded.objectPath,
        updatedAt: serverTimestamp(),
      });
      if (prevBucket && prevPath && prevPath !== uploaded.objectPath) {
        void deleteSupabaseObject(prevBucket, prevPath).catch(() => {});
      }
      await refreshProfile();
      toast.success('Profile photo updated.');
    } catch (err: unknown) {
      if (uploadedBucket && uploadedPath) {
        void deleteSupabaseObject(uploadedBucket, uploadedPath).catch(() => {});
      }
      toast.error(err instanceof Error ? err.message : 'Unable to upload profile photo.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        displayName: displayName.trim().slice(0, 120),
        phone: phone.trim().slice(0, 32),
        bio: bio.trim().slice(0, 500),
        preferredLanguage,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Profile Settings"
        subtitle="Manage your personal information and default AI language preference."
      />
      <Card className="max-w-2xl p-6">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {photoUrl ? (
                <img src={photoUrl} alt={profile?.displayName || 'Profile'} className="h-full w-full object-cover" />
              ) : (
                (profile?.displayName || 'U').slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <Label htmlFor="prof-photo" className="mb-1">Profile photo (optional — PNG, JPG, WEBP, GIF, max 5 MB)</Label>
              <label
                htmlFor="prof-photo"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                {photoUploading ? 'Uploading...' : 'Upload photo'}
                <input
                  id="prof-photo"
                  type="file"
                  accept={PROFILE_IMAGE_ACCEPT}
                  disabled={photoUploading}
                  className="sr-only"
                  onChange={(e) => {
                    void handlePhotoUpload(e.target.files?.[0] || null);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="prof-name">Full name</Label>
              <Input
                id="prof-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="prof-email">Institutional email</Label>
              <Input id="prof-email" value={profile?.email || ''} disabled />
            </div>
            <div>
              <Label htmlFor="prof-role">Assigned role</Label>
              <Input id="prof-role" value={(profile?.role || '').toUpperCase()} disabled />
            </div>
            <div>
              <Label htmlFor="prof-phone">Phone number</Label>
              <Input
                id="prof-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 ..."
              />
            </div>
            <div>
              <Label htmlFor="prof-dept">Department</Label>
              <Input id="prof-dept" value={profile?.departmentName || 'Institution-wide'} disabled />
            </div>
            <div>
              <Label htmlFor="prof-lang">Default AI language</Label>
              <Select
                id="prof-lang"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
              >
                <option value="en">English</option>
                <option value="ta">Tamil (தமிழ்)</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="prof-bio">Bio</Label>
            <Textarea
              id="prof-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Short academic biography..."
            />
          </div>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save changes'}
          </Button>
        </form>
      </Card>
    </div>
  );
}

export function MessagesView({
  contacts,
}: {
  contacts: Array<{ id: string; name: string; roleLabel: string }>;
}) {
  const { firebaseUser, profile } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [recipientId, setRecipientId] = useState(contacts[0]?.id || '');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadMessages = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [sentSnap, recvSnap] = await Promise.all([
        getDocs(query(collection(db, 'messages'), where('senderId', '==', firebaseUser.uid), limit(50))),
        getDocs(query(collection(db, 'messages'), where('recipientId', '==', firebaseUser.uid), limit(50))),
      ]);
      const merged = new Map<string, Message>();
      sentSnap.docs.forEach((d) => merged.set(d.id, { id: d.id, ...(d.data() as Omit<Message, 'id'>) }));
      recvSnap.docs.forEach((d) => merged.set(d.id, { id: d.id, ...(d.data() as Omit<Message, 'id'>) }));
      setMessages(Array.from(merged.values()));
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (!recipientId && contacts[0]?.id) setRecipientId(contacts[0].id);
  }, [contacts, recipientId]);

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !recipientId || !body.trim()) return;
    const recipient = contacts.find((c) => c.id === recipientId);
    setSending(true);
    try {
      await addDoc(collection(db, 'messages'), {
        senderId: firebaseUser.uid,
        senderName: profile.displayName,
        senderRole: profile.role,
        recipientId,
        recipientName: recipient?.name || 'User',
        body: body.trim().slice(0, 2000),
        read: false,
        createdAt: serverTimestamp(),
      });
      setBody('');
      toast.success('Message sent.');
      await loadMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Messages"
        subtitle="Authorized communication between assigned faculty and students."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-6 lg:col-span-5">
          <form onSubmit={sendMessage} className="space-y-4">
            <div>
              <Label htmlFor="msg-recipient">Recipient</Label>
              <Select
                id="msg-recipient"
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                required
              >
                <option value="">Select recipient</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.roleLabel})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="msg-body">Message</Label>
              <Textarea
                id="msg-body"
                rows={4}
                placeholder="Write your academic message..."
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={sending || !recipientId} className="w-full">
              <Send className="h-4 w-4" />
              {sending ? 'Sending...' : 'Send message'}
            </Button>
          </form>
        </Card>
        <Card className="p-6 lg:col-span-7">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Conversation log
          </h3>
          {loading ? (
            <p className="text-xs text-slate-500">Loading messages...</p>
          ) : messages.length === 0 ? (
            <EmptyState
              title="No messages yet"
              description="Start a conversation with an assigned faculty member or student."
            />
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {messages.map((m) => {
                const mine = m.senderId === firebaseUser?.uid;
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3.5 text-sm ${
                      mine
                        ? 'border-indigo-200 bg-indigo-50/50 dark:border-indigo-900/60 dark:bg-indigo-950/30'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {mine ? `To: ${m.recipientName || 'Recipient'}` : `From: ${m.senderName || 'Sender'}`}
                      </span>
                      <span>{formatShortDate(m.createdAt)}</span>
                    </div>
                    <p className="mt-1.5 text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{m.body}</p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function AnnouncementsFeed({ items }: { items: Announcement[] }) {
  if (!items.length) {
    return (
      <EmptyState
        title="No announcements yet"
        description="Institution and course announcements will appear here."
      />
    );
  }
  return (
    <div className="space-y-3">
      {items.map((a) => (
        <Card key={a.id} className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {a.title}
            </h3>
            <StatusText
              tone={a.priority === 'urgent' ? 'rose' : a.priority === 'important' ? 'amber' : 'slate'}
            >
              {a.priority || 'normal'}
            </StatusText>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{a.body}</p>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {a.authorName || a.authorRole} · Audience: {a.audience} · {formatShortDate(a.createdAt)}
          </p>
        </Card>
      ))}
    </div>
  );
}

export function NotificationsListView() {
  const { firebaseUser } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'notifications'), where('userId', '==', firebaseUser.uid), limit(50))
      );
      setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) })));
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const markRead = async (n: AppNotification) => {
    try {
      await updateDoc(doc(db, 'notifications', n.id), { read: true });
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    } catch {
      toast.error('Unable to update notification.');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Notifications"
        subtitle="Assignment reminders, exams, results, attendance alerts, and live class updates."
      />
      {loading ? (
        <p className="text-sm text-slate-500">Loading notifications...</p>
      ) : items.length === 0 ? (
        <EmptyState title="All caught up" description="No notifications at the moment." />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <Card key={n.id} className="flex items-start justify-between gap-4 p-4">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{n.title}</p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                <p className="mt-2 text-[11px] text-slate-400">
                  {n.category.replace('_', ' ')} · {formatShortDate(n.createdAt)}
                </p>
              </div>
              {!n.read ? (
                <Button size="sm" variant="outline" onClick={() => void markRead(n)}>
                  Mark read
                </Button>
              ) : (
                <span className="text-xs text-slate-400">Read</span>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

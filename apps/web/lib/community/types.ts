// The community app's data. No type here holds an email, phone number or real name:
// those stay with the login service and are never sent to other students.

export type Character = 'girl' | 'boy';

export interface Profile {
  id: string;
  /** The made-up name shown everywhere, like "MoonBunny21". */
  handle: string;
  character: Character;
  top: string | null;
  bottom: string | null;
  /** 'admin' can hide posts and ban accounts. */
  role: 'member' | 'admin';
  banned: boolean;
  createdAt: string;
}

export interface Post {
  id: string;
  author: Profile;
  text: string;
  /** An anime selfie from the studio (never a real photo), as a URL. */
  image: string | null;
  createdAt: string;
  likes: number;
  likedByMe: boolean;
  comments: number;
  hidden: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  author: Profile;
  text: string;
  createdAt: string;
}

export interface Report {
  id: string;
  kind: 'post' | 'user';
  targetId: string;
  reason: string;
  reporter: Profile;
  createdAt: string;
  /** What was reported, so an admin can judge it. */
  post?: Post;
  user?: Profile;
  resolved: boolean;
}

export type NewProfile = Pick<Profile, 'handle' | 'character' | 'top' | 'bottom'>;

export interface CommunityStore {
  /** 'demo': saved only in this browser. 'live': Supabase. */
  readonly kind: 'demo' | 'live';
  /** Sends a 6-digit code to the email. In demo mode the code is returned so it can be shown. */
  sendCode(email: string): Promise<{ demoCode?: string }>;
  /** Signs in with the code; returns the profile, or null if the student still has to make one. */
  verifyCode(email: string, code: string): Promise<Profile | null>;
  /** The signed-in student's profile; undefined when nobody is signed in, null before a profile exists. */
  me(): Promise<Profile | null | undefined>;
  signOut(): Promise<void>;
  isHandleFree(handle: string): Promise<boolean>;
  saveProfile(p: NewProfile): Promise<Profile>;

  listPosts(): Promise<Post[]>;
  createPost(text: string, image: Blob | null): Promise<Post>;
  deletePost(postId: string): Promise<void>;
  toggleLike(postId: string): Promise<{ likes: number; likedByMe: boolean }>;
  listComments(postId: string): Promise<Comment[]>;
  addComment(postId: string, text: string): Promise<Comment>;

  report(kind: 'post' | 'user', targetId: string, reason: string): Promise<void>;
  block(profileId: string): Promise<void>;
  unblock(profileId: string): Promise<void>;
  blocked(): Promise<Profile[]>;

  // admins only
  listReports(): Promise<Report[]>;
  setPostHidden(postId: string, hidden: boolean): Promise<void>;
  setBanned(profileId: string, banned: boolean): Promise<void>;
  resolveReport(reportId: string): Promise<void>;
}

export class CommunityError extends Error {}

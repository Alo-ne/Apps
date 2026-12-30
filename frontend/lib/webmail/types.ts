export interface Email {
  id: string;
  messageId: string;
  subject: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc?: EmailAddress[];
  bcc?: EmailAddress[];
  originalTo?: string;
  date: string;
  body: {
    text?: string;
    html?: string;
  };
  attachments: Attachment[];
  isRead: boolean;
  isStarred: boolean;
  isTrashed: boolean;
  isDraft: boolean;
  isSent: boolean;
  replyTo?: string;
  inReplyTo?: string;
  references?: string[];
  folder: EmailFolder;
  isLoaded?: boolean;
  problem?: string;
  sender?: SenderCheck;
  senderKey?: Uint8Array<ArrayBuffer>;
}

export type SenderCheck = 'verified' | 'passedOn' | 'firstKey' | 'unsigned' | 'invalid' | 'otherKey' | 'unknown' | 'unchecked';

export type Delivery =
  | { way: 'sealed'; recipients: { address: string; publicKey: Uint8Array<ArrayBuffer>; envelope?: string }[] }
  | { way: 'readable'; because: 'alias' | 'notPrivate'; addresses: string[] }
  | { way: 'ask'; address: string; newKey?: Uint8Array<ArrayBuffer> };

export interface EmailAddress {
  name?: string;
  address: string;
}

export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  contentId?: string;
}

export type EmailFolder =
  | 'inbox'
  | 'sent'
  | 'drafts'
  | 'trash'
  | 'starred'
  | 'spam'
  | 'archive';

export interface EmailListParams {
  folder?: EmailFolder;
  page?: number;
  limit?: number;
  search?: string;
  address?: string;
  refresh?: boolean;
  unreadOnly?: boolean;
}

export interface EmailListResponse {
  emails: Email[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface SendEmailRequest {
  from?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: {
    text?: string;
    html?: string;
  };
  attachments?: File[];
  replyTo?: string;
  inReplyTo?: string;
  references?: string[];
  draftId?: string;
  delivery?: Delivery;
}

export interface DraftEmail {
  id?: string;
  from?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: {
    text?: string;
    html?: string;
  };
  attachments?: Attachment[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FolderCount {
  folder: EmailFolder;
  total: number;
  unread: number;
}

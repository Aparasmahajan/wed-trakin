import { QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import type {
  ActivityDTO,
  CreateWeddingInput,
  DashboardDTO,
  EntryDTO,
  EntryHistoryDTO,
  EntryInput,
  FunctionDTO,
  FunctionInput,
  GrantDTO,
  GrantInput,
  InviteInput,
  InvitePreviewDTO,
  MemberDTO,
  Page,
  PaymentInput,
  PendingInviteDTO,
  SectionDetailDTO,
  SectionDTO,
  SectionInput,
  TrashDTO,
  WeddingDTO,
  WeddingSummaryDTO,
} from '@shaadi/core';
import { del, get, patch, post, put, upload } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 20_000, retry: (n, e: any) => n < 2 && e?.status !== 403 && e?.status !== 404 },
  },
});

const k = {
  weddings: ['weddings'] as const,
  invites: ['invites'] as const,
  wedding: (w: string) => ['w', w] as const,
  dashboard: (w: string) => ['w', w, 'dashboard'] as const,
  sections: (w: string) => ['w', w, 'sections'] as const,
  section: (w: string, s: string) => ['w', w, 'section', s] as const,
  entries: (w: string, s: string) => ['w', w, 'entries', s] as const,
  entry: (w: string, e: string) => ['w', w, 'entry', e] as const,
  functions: (w: string) => ['w', w, 'functions'] as const,
  members: (w: string) => ['w', w, 'members'] as const,
  grants: (w: string, m: string) => ['w', w, 'grants', m] as const,
  myTasks: (w: string) => ['w', w, 'my-tasks'] as const,
  activity: (w: string) => ['w', w, 'activity'] as const,
};

/** Money/entry changes ripple into totals everywhere — refresh the whole wedding. */
const useInvalidateWedding = (w: string) => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['w', w] });
};

// ── reads ───────────────────────────────────────────────────────────────────
export const useWeddings = () => useQuery({ queryKey: k.weddings, queryFn: () => get<WeddingSummaryDTO[]>('/weddings') });
export const useWedding = (w: string) => useQuery({ queryKey: k.wedding(w), queryFn: () => get<WeddingDTO>(`/weddings/${w}`) });
export const useDashboard = (w: string) => useQuery({ queryKey: k.dashboard(w), queryFn: () => get<DashboardDTO>(`/weddings/${w}/dashboard`) });
export const useSections = (w: string) => useQuery({ queryKey: k.sections(w), queryFn: () => get<SectionDTO[]>(`/weddings/${w}/sections`) });
export const useSection = (w: string, s: string) =>
  useQuery({ queryKey: k.section(w, s), queryFn: () => get<SectionDetailDTO>(`/weddings/${w}/sections/${s}`), enabled: !!s });
/**
 * A paged list (newest first) flattened into `data`. Call `loadMore` when the list
 * nears its end; `all: true` keeps loading until everything is in.
 */
function usePaged<T>(queryKey: readonly unknown[], path: string, opts: { all?: boolean; enabled?: boolean } = {}) {
  const q = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => get<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}limit=50${pageParam ? `&cursor=${pageParam}` : ''}`),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: opts.enabled ?? true,
  });
  const data = useMemo(() => q.data?.pages.flatMap((p) => p.items), [q.data]);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (opts.all && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [opts.all, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  };
  return { ...q, data, loadMore };
}

export const useEntries = (w: string, s: string, opts: { all?: boolean } = {}) => usePaged<EntryDTO>(k.entries(w, s), `/weddings/${w}/sections/${s}/entries`, opts);
export const useEntry = (w: string, e: string) => useQuery({ queryKey: k.entry(w, e), queryFn: () => get<EntryDTO>(`/weddings/${w}/entries/${e}`) });
export const useFunctions = (w: string) => useQuery({ queryKey: k.functions(w), queryFn: () => get<FunctionDTO[]>(`/weddings/${w}/functions`) });
export const useMembers = (w: string) => useQuery({ queryKey: k.members(w), queryFn: () => get<MemberDTO[]>(`/weddings/${w}/members`) });
export const useGrants = (w: string, m: string) =>
  useQuery({ queryKey: k.grants(w, m), queryFn: () => get<Array<GrantDTO & { explicit: boolean }>>(`/weddings/${w}/members/${m}/grants`) });
export const useMyTasks = (w: string) => useQuery({ queryKey: k.myTasks(w), queryFn: () => get<EntryDTO[]>(`/weddings/${w}/my-tasks`) });
export const useActivity = (w: string) => usePaged<ActivityDTO>(k.activity(w), `/weddings/${w}/activity`);

// ── writes ──────────────────────────────────────────────────────────────────
export function useCreateWedding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: CreateWeddingInput) => post<{ id: string }>('/weddings', b),
    onSuccess: () => qc.invalidateQueries({ queryKey: k.weddings }),
  });
}

export function useCreateEntry(w: string, s: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: EntryInput) => post<EntryDTO>(`/weddings/${w}/sections/${s}/entries`, b), onSuccess: inv });
}

export function useUpdateEntry(w: string, e: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: Partial<EntryInput> & { version: number }) => patch<EntryDTO>(`/weddings/${w}/entries/${e}`, b), onSuccess: inv });
}

export function useDeleteEntry(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (e: string) => del(`/weddings/${w}/entries/${e}`), onSuccess: inv });
}

export function useAddPayment(w: string, e: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({
    mutationFn: (b: PaymentInput) => post<{ paymentId: string; status: string; pending: boolean; entry: EntryDTO }>(`/weddings/${w}/entries/${e}/payments`, b),
    onSuccess: inv,
  });
}

/** Uploads a receipt (FormData with `file`, optional `paymentId`); the server answers with the updated entry. */
export function useUploadReceipt(w: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => upload<EntryDTO>(`/weddings/${w}/entries/${e}/attachments`, form),
    onSuccess: (entry) => {
      qc.setQueryData(k.entry(w, e), entry);
      void qc.invalidateQueries({ queryKey: k.activity(w) });
    },
  });
}

export function useDeleteReceipt(w: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del<EntryDTO>(`/weddings/${w}/entries/attachments/${id}`),
    onSuccess: (entry) => qc.setQueryData(k.entry(w, e), entry),
  });
}

export function usePaymentAction(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' | 'delete' }) =>
      action === 'delete' ? del(`/weddings/${w}/entries/payments/${id}`) : post(`/weddings/${w}/entries/payments/${id}/${action}`),
    onSuccess: inv,
  });
}

export function useCreateSection(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: Partial<SectionInput> & { name: string }) => post<{ id: string }>(`/weddings/${w}/sections`, b), onSuccess: inv });
}

export function useUpdateSection(w: string, s: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: Record<string, unknown>) => patch(`/weddings/${w}/sections/${s}`, b), onSuccess: inv });
}

export function useDeleteSection(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (s: string) => del(`/weddings/${w}/sections/${s}`), onSuccess: inv });
}

export function useAddColumn(w: string, s: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: { label: string; type: string; options?: string[] }) => post(`/weddings/${w}/sections/${s}/columns`, b), onSuccess: inv });
}

export function useDeleteColumn(w: string, s: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (cid: string) => del(`/weddings/${w}/sections/${s}/columns/${cid}`), onSuccess: inv });
}

export function useCreateFunction(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: Partial<FunctionInput> & { name: string }) => post<FunctionDTO>(`/weddings/${w}/functions`, b), onSuccess: inv });
}

export function useUpdateFunction(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: ({ id, ...b }: Partial<FunctionInput> & { id: string }) => patch(`/weddings/${w}/functions/${id}`, b), onSuccess: inv });
}

export function useDeleteFunction(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (id: string) => del(`/weddings/${w}/functions/${id}`), onSuccess: inv });
}

export function useInvite(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: InviteInput) => post<MemberDTO & { inviteToken: string }>(`/weddings/${w}/members`, b), onSuccess: inv });
}

/** New invite link for someone who hasn't joined (the old link stops working). */
export function useNewInviteLink(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (m: string) => post<{ inviteToken: string; inviteExpiresAt: string }>(`/weddings/${w}/members/${m}/invite-link`), onSuccess: inv });
}

export const useEntryHistory = (w: string, e: string, enabled: boolean) =>
  useQuery({ queryKey: ['w', w, 'history', e], queryFn: () => get<EntryHistoryDTO[]>(`/weddings/${w}/entries/${e}/history`), enabled });

// ── archive & trash ─────────────────────────────────────────────────────────
export const useTrash = (w: string) => useQuery({ queryKey: ['w', w, 'trash'], queryFn: () => get<TrashDTO>(`/weddings/${w}/trash`) });
export function useRestore(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({
    mutationFn: (x: { kind: 'entries' | 'sections' | 'archived'; id: string }) =>
      x.kind === 'archived' ? patch(`/weddings/${w}/sections/${x.id}`, { archived: false }) : post(`/weddings/${w}/trash/${x.kind}/${x.id}/restore`),
    onSuccess: inv,
  });
}

// ── invitations (mine) ──────────────────────────────────────────────────────
export const useMyInvites = (enabled = true) => useQuery({ queryKey: k.invites, queryFn: () => get<PendingInviteDTO[]>('/invites'), enabled });
export const useInvitePreview = (token: string) =>
  useQuery({ queryKey: ['invite-link', token], queryFn: () => get<InvitePreviewDTO>(`/invites/link/${token}`), retry: false });

function useAfterJoin() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: k.invites }), qc.invalidateQueries({ queryKey: k.weddings })]);
}
export function useAcceptInvite() {
  const done = useAfterJoin();
  return useMutation({ mutationFn: (id: string) => post<{ weddingId: string }>(`/invites/${id}/accept`), onSuccess: done });
}
export function useAcceptInviteLink() {
  const done = useAfterJoin();
  return useMutation({ mutationFn: (token: string) => post<{ weddingId: string }>(`/invites/link/${token}/accept`), onSuccess: done });
}
export function useDeclineInvite() {
  const done = useAfterJoin();
  return useMutation({ mutationFn: (id: string) => post(`/invites/${id}/decline`), onSuccess: done });
}

export function useUpdateMember(w: string, m: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (b: Record<string, unknown>) => patch(`/weddings/${w}/members/${m}`, b), onSuccess: inv });
}

export function useRemoveMember(w: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (m: string) => del(`/weddings/${w}/members/${m}`), onSuccess: inv });
}

export function usePutGrants(w: string, m: string) {
  const inv = useInvalidateWedding(w);
  return useMutation({ mutationFn: (grants: GrantInput[]) => put(`/weddings/${w}/members/${m}/grants`, { grants }), onSuccess: inv });
}

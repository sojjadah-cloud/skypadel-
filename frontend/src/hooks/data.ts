import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { Cart, PublicSettings, User } from '@/types/api';

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: () => api.get<PublicSettings>('/api/settings'), staleTime: 60_000 });
}

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api.get<{ user: User | null }>('/api/auth/me').then((r) => r.user), staleTime: 5 * 60_000 });
}

export function useAuthActions() {
  const qc = useQueryClient();
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['me'] }), qc.invalidateQueries({ queryKey: ['cart'] })]);
  return {
    login: useMutation({
      mutationFn: (b: { email: string; password: string }) => api.post<{ user: User }>('/api/auth/login', b),
      onSuccess: refresh,
    }),
    register: useMutation({
      mutationFn: (b: { name: string; email: string; password: string; phone?: string; locale: string }) => api.post<{ user: User }>('/api/auth/register', b),
      onSuccess: refresh,
    }),
    logout: useMutation({
      mutationFn: () => api.post('/api/auth/logout'),
      onSuccess: () => {
        qc.setQueryData(['me'], null);
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'settings' && q.queryKey[0] !== 'me' });
      },
    }),
  };
}

export function useCart() {
  return useQuery({ queryKey: ['cart'], queryFn: () => api.get<{ cart: Cart }>('/api/cart').then((r) => r.cart), staleTime: 30_000 });
}

export function useCartActions() {
  const qc = useQueryClient();
  const set = (r: { cart: Cart }) => qc.setQueryData(['cart'], r.cart);
  return {
    add: useMutation({ mutationFn: (b: { variantId: string; quantity: number }) => api.post<{ cart: Cart }>('/api/cart/items', b), onSuccess: set }),
    update: useMutation({
      mutationFn: (b: { itemId: string; quantity: number }) => api.patch<{ cart: Cart }>(`/api/cart/items/${b.itemId}`, { quantity: b.quantity }),
      onSuccess: set,
    }),
    remove: useMutation({ mutationFn: (itemId: string) => api.del<{ cart: Cart }>(`/api/cart/items/${itemId}`), onSuccess: set }),
  };
}

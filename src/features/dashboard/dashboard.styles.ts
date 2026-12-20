import { StyleSheet } from 'react-native';

export const colors = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  primary: '#2563EB',
  primaryLight: '#EFF6FF',
  text: '#0F172A',
  secondary: '#64748B',
  border: '#E2E8F0',
  success: '#15803D',
  danger: '#DC2626',
  warning: '#B45309',
};

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },

  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 24,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  storeName: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },

  date: {
    fontSize: 13,
    color: colors.secondary,
    marginTop: 4,
  },

  section: {
    gap: 12,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },

  gridItem: {
    flexBasis: '45%',
    flexGrow: 1,
    minWidth: 0,
  },

  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },

  metricLabel: {
    fontSize: 13,
    color: colors.secondary,
  },

  metricValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },

  actionContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },

  action: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },

  actionIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  actionLabel: {
    fontSize: 12,
    color: colors.text,
    textAlign: 'center',
  },

  panel: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 12,
    gap: 10,
  },

  rowLabel: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
  },

  rowValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },

  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },

  transactionInfo: {
    flex: 1,
    gap: 4,
  },

  transactionTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },

  transactionDate: {
    fontSize: 12,
    color: colors.secondary,
  },

  empty: {
    alignItems: 'center',
    padding: 24,
    gap: 8,
  },

  emptyText: {
    fontSize: 14,
    color: colors.secondary,
    textAlign: 'center',
  },

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },

  errorText: {
    color: colors.danger,
    fontSize: 14,
    textAlign: 'center',
  },

  button: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },

  buttonText: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: '600',
  },

  filterContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  filter: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },

  filterActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },

  filterText: {
    fontSize: 12,
    color: colors.secondary,
  },

  filterTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },

  link: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '500',
  },

  iconButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },

  pressed: {
    opacity: 0.65,
  },
});

import { Lock } from 'lucide-react';
import { EmptyState, Panel } from '../ui/basic';

export function NoAccess() {
  return <Panel><EmptyState icon={<Lock className="size-8" />} title="No access / Немає доступу">Your role does not include this section.</EmptyState></Panel>;
}

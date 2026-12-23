import { runSimulated } from '../../../common/simulation';
import { auditContext } from '../../audit/audit-context';

/** Runs an action of a simulated user: the audit log names them. Null is a guest. */
export const actAs = <T>(userId: string | null, action: () => Promise<T>): Promise<T> =>
  auditContext.run({ userId, ip: null }, () => runSimulated(action));

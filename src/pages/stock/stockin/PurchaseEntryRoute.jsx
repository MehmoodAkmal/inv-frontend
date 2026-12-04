import { lazy } from 'react';
import { Navigate } from 'react-router-dom';
import { useNewDesign } from '../../../navigation/designPreference';

const PurchaseEntry = lazy(() => import('../../PurchaseEntry'));

/** /purchase-entry: the new design opens the new Stock in screen; the old design keeps its page. */
export default function PurchaseEntryRoute() {
  return useNewDesign() ? <Navigate to="/stock/in" replace /> : <PurchaseEntry />;
}

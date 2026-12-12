import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshPlatform } from '../platformQueries';

/** Opens the New client form, then the show-once sign in details. */
export function useNewClient() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [loginDetails, setLoginDetails] = useState(null);
  const onCreated = (result) => {
    setOpen(false);
    if (!result) return;
    setLoginDetails({
      kind: 'created',
      business: result.organization?.name,
      name: result.owner?.name,
      email: result.owner?.email,
      password: result.temporaryPassword,
    });
    refreshPlatform(qc);
  };
  return { open, setOpen, onCreated, loginDetails, setLoginDetails };
}

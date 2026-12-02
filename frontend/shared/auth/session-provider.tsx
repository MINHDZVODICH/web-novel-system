"use client";

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { sessionClient, type SessionClient } from "./session-client";

const Context = createContext<SessionClient>(sessionClient);

export function SessionProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    void sessionClient.bootstrap().catch(() => {});
  }, []);
  return <Context.Provider value={sessionClient}>{children}</Context.Provider>;
}

export function useSession() {
  const client = useContext(Context);
  const state = useSyncExternalStore(
    client.subscribe,
    client.getSnapshot,
    client.getServerSnapshot,
  );
  return {
    ...state,
    login: client.login.bind(client),
    logout: client.logout.bind(client),
    reloadUser: client.reloadUser.bind(client),
    refresh: client.refresh.bind(client),
  };
}

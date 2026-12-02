import { createHttpHarness, type HttpHarness } from "./http-harness";
import { FakeCredentialProvider } from "./fake-credential-provider";
import { MutableClock } from "./session-fixture";

export interface WireAuthUiServer {
  h: HttpHarness;
  provider: FakeCredentialProvider;
  clock: MutableClock;
}

export async function createWireAuthUiServer(): Promise<WireAuthUiServer> {
  const provider = new FakeCredentialProvider();
  const clock = new MutableClock();
  const h = await createHttpHarness({
    credentialProvider: provider,
    clock,
  });
  return { h, provider, clock };
}

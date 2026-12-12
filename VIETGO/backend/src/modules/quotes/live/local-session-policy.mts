// .mts tools are intentionally outside the production tsconfig src/**/*.ts glob.
export function localSessionUserId(mode: string | undefined, args: string[], id: string | undefined): bigint {
  if (mode !== 'development' || !args.includes('--local-user-session')) throw new Error('Explicit development-only session opt-in required');
  if (!id || !/^-?[0-9]+$/.test(id) || BigInt(id) === 0n || BigInt(id) < -9223372036854775808n || BigInt(id) > 9223372036854775807n) {
    throw new Error('QUOTES_LOCAL_USER_ID must explicitly designate an existing development USER');
  }
  return BigInt(id);
}

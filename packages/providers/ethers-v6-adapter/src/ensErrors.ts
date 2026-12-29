import { AbiCoder, CallExceptionError, dataSlice, getBytes, isError, makeError, toUtf8String } from 'ethers'

// The call to the ENS Universal Resolver that ethers starts a name lookup with: requireResolver(bytes)
const REQUIRE_RESOLVER = '0xc285238a'
// Its revert for a name that has no resolver: ResolverNotFound(bytes)
const RESOLVER_NOT_FOUND = '0x77209fe8'

/**
 * Ethers 6.17.0 and later throw this revert for a name that is not registered, where older versions returned null.
 * Any other error (network, gateway, other reverts) does not mean that the name is missing.
 */
function isNameNotFound(error: unknown): error is CallExceptionError & { data: string } {
  return (
    isError(error, 'CALL_EXCEPTION') &&
    !!error.transaction?.data?.startsWith(REQUIRE_RESOLVER) &&
    !!error.data?.startsWith(RESOLVER_NOT_FOUND)
  )
}

/** Turns the error for a name that is not registered back into null, and rethrows any other error. */
export function nullIfNameNotFound(error: unknown): null {
  if (isNameNotFound(error)) return null
  throw error
}

/**
 * Reports a name that is not registered with the same error code as ethers before 6.17.0, and rethrows any other error.
 */
export function throwUnconfiguredName(error: unknown): never {
  if (!isNameNotFound(error)) throw error

  const [dnsName] = AbiCoder.defaultAbiCoder().decode(['bytes'], dataSlice(error.data, 4))
  throw makeError('unconfigured name', 'UNCONFIGURED_NAME', { value: decodeDnsName(dnsName) })
}

function decodeDnsName(encoded: string): string {
  const bytes = getBytes(encoded)
  const labels: string[] = []

  for (let i = 0, length = bytes[0]; length; i += length + 1, length = bytes[i]) {
    labels.push(toUtf8String(bytes.slice(i + 1, i + 1 + length)))
  }

  return labels.join('.')
}

import { EthersV6Adapter } from '@cowprotocol/sdk-ethers-v6-adapter'
import * as ethersV6 from 'ethers-v6'

import { TEST_PRIVATE_KEY } from './setup'

const NAME = 'not-registered.eth'
const TYPES = { Order: [{ name: 'receiver', type: 'address' }] }
const BALANCE_OF_ABI = ['function balanceOf(address) view returns (uint256)']

// The reverts of the ENS Universal Resolver
const ENS_ERRORS = new ethersV6.Interface([
  'error ResolverNotFound(bytes name)',
  'error ResolverNotContract(bytes name, address resolver)',
])
const RESOLVER_NOT_FOUND = ENS_ERRORS.encodeErrorResult('ResolverNotFound', [ethersV6.dnsEncode(NAME)])
const RESOLVER_NOT_CONTRACT = ENS_ERRORS.encodeErrorResult('ResolverNotContract', [
  ethersV6.dnsEncode(NAME),
  ethersV6.ZeroAddress,
])

/** Mainnet provider without a network connection: every request reverts with the given data */
class RevertingProvider extends ethersV6.JsonRpcProvider {
  constructor(private revertData: string) {
    super('http://localhost', 1, { staticNetwork: true, batchMaxCount: 1 })
  }

  async _send(payload: ethersV6.JsonRpcPayload | ethersV6.JsonRpcPayload[]): Promise<any[]> {
    return [payload].flat().map(({ id }) => ({
      id,
      error: { code: 3, message: 'execution reverted', data: this.revertData },
    }))
  }
}

function createAdapter(revertData: string) {
  const wallet = new ethersV6.Wallet(TEST_PRIVATE_KEY, new RevertingProvider(revertData))
  const adapter = new EthersV6Adapter({ provider: wallet.provider as ethersV6.Provider, signer: wallet })

  return {
    adapter,
    signer: adapter.signer,
    v3Signer: new adapter.TypedDataV3Signer(wallet),
    intChainIdSigner: new adapter.IntChainIdTypedDataV4Signer(wallet),
  }
}

describe('ENS names in the ethers v6 adapter', () => {
  test('should report a name that is not registered as unconfigured', async () => {
    const { adapter, signer } = createAdapter(RESOLVER_NOT_FOUND)
    const expected = { code: 'UNCONFIGURED_NAME', value: NAME }
    const balanceOf = { address: ethersV6.ZeroAddress, abi: BALANCE_OF_ABI, functionName: 'balanceOf', args: [NAME] }

    await expect(signer.signTypedData({}, TYPES, { receiver: NAME })).rejects.toMatchObject(expected)
    await expect(signer.signTransaction({ to: NAME })).rejects.toMatchObject(expected)
    await expect(signer.sendTransaction({ to: NAME })).rejects.toMatchObject(expected)
    await expect(signer.estimateGas({ to: NAME })).rejects.toMatchObject(expected)
    await expect(adapter.getCode(NAME)).rejects.toMatchObject(expected)
    await expect(adapter.getStorageAt(NAME, 0)).rejects.toMatchObject(expected)
    await expect(adapter.call({ to: NAME })).rejects.toMatchObject(expected)
    await expect(adapter.readContract(balanceOf)).rejects.toMatchObject(expected)
  })

  test('should not build typed data for a name that is not registered', async () => {
    const { v3Signer, intChainIdSigner } = createAdapter(RESOLVER_NOT_FOUND)
    const expected = { code: 'INVALID_ARGUMENT', shortMessage: 'invalid address' }

    await expect(v3Signer.signTypedData({}, TYPES, { receiver: NAME })).rejects.toMatchObject(expected)
    await expect(intChainIdSigner.signTypedData({}, TYPES, { receiver: NAME })).rejects.toMatchObject(expected)
  })

  test('should keep any other error of the name lookup', async () => {
    const { signer, v3Signer, intChainIdSigner } = createAdapter(RESOLVER_NOT_CONTRACT)
    const expected = { code: 'CALL_EXCEPTION', data: RESOLVER_NOT_CONTRACT }

    await expect(signer.signTypedData({}, TYPES, { receiver: NAME })).rejects.toMatchObject(expected)
    await expect(signer.estimateGas({ to: NAME })).rejects.toMatchObject(expected)
    await expect(v3Signer.signTypedData({}, TYPES, { receiver: NAME })).rejects.toMatchObject(expected)
    await expect(intChainIdSigner.signTypedData({}, TYPES, { receiver: NAME })).rejects.toMatchObject(expected)
  })

  test('should keep the revert of a call that is not a name lookup', async () => {
    const { adapter, signer } = createAdapter(RESOLVER_NOT_FOUND)
    const expected = { code: 'CALL_EXCEPTION', data: RESOLVER_NOT_FOUND }

    await expect(signer.estimateGas({ to: ethersV6.ZeroAddress })).rejects.toMatchObject(expected)
    await expect(adapter.call({ to: ethersV6.ZeroAddress })).rejects.toMatchObject(expected)
  })
})

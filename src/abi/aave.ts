export const aavePoolAbi = [
  {
    type: 'function',
    name: 'flashLoanSimple',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'receiverAddress', type: 'address' },
      { name: 'asset', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'params', type: 'bytes' },
      { name: 'referralCode', type: 'uint16' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'FLASHLOAN_PREMIUM_TOTAL',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint128' }],
  },
] as const;

export const balancerVaultAbi = [
  {
    type: 'function',
    name: 'flashLoan',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'recipient', type: 'address' },
      { name: 'tokens', type: 'address[]' },
      { name: 'amounts', type: 'uint256[]' },
      { name: 'userData', type: 'bytes' },
    ],
    outputs: [],
  },
] as const;

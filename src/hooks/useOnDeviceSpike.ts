import { useFeatureFlag } from '@/hooks/useFeatureFlag';

/**
 * Gate for the on-device inference spike (docs/mobile/on-device-inference.md).
 * Off by default; off is the current, safe behaviour. Pass the result to `runSpike({ enabled })`.
 */
export function useOnDeviceSpikeEnabled(): boolean {
  return useFeatureFlag('on_device_inference_spike');
}

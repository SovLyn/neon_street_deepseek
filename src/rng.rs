/// A seedable SplitMix64 stream with independently salted subsystem seeds.
pub(crate) struct Rng(u64);

impl Rng {
    pub(crate) fn new(seed: u32, stream: u32) -> Self {
        Self((u64::from(stream) << 32) | u64::from(seed))
    }

    pub(crate) fn next(&mut self) -> u32 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        (z ^ (z >> 31)) as u32
    }

    pub(crate) fn below(&mut self, end: u32) -> u32 {
        ((u64::from(self.next()) * u64::from(end)) >> 32) as u32
    }

    pub(crate) fn unit(&mut self) -> f32 {
        (self.next() >> 8) as f32 * (1.0 / 16_777_216.0)
    }

    pub(crate) fn range(&mut self, min: f32, max: f32) -> f32 {
        min + (max - min) * self.unit()
    }

    pub(crate) fn sign(&mut self) -> f32 {
        if self.below(2) == 0 { -1.0 } else { 1.0 }
    }

    pub(crate) fn shuffle<T>(&mut self, array: &mut [T]) {
        for last in (1..array.len()).rev() {
            array.swap(last, self.below(last as u32 + 1) as usize);
        }
    }
}

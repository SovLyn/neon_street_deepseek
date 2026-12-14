use serde::Serialize;

use crate::{
    rng::Rng,
    world::{EVENT_FIRST, EVENT_GAP},
};

#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum EventKind {
    Ufo,
    Cat,
    Surge,
}

impl EventKind {
    const ALL: [Self; 3] = [Self::Ufo, Self::Cat, Self::Surge];

    fn duration(self) -> f64 {
        match self {
            Self::Ufo => 11.0,
            Self::Cat => 3.6,
            Self::Surge => 2.4,
        }
    }
}

#[derive(Clone, Copy, Serialize)]
pub(crate) struct EventFrame {
    pub(crate) kind: EventKind,
    pub(crate) progress: f32,
    pub(crate) variant: u32,
}

struct Active {
    kind: EventKind,
    variant: u32,
}

pub(crate) struct Events {
    rng: Rng,
    active: Option<Active>,
    last: Option<EventKind>,
    remaining: f64,
}

impl Events {
    pub(crate) fn new(seed: u32) -> Self {
        let mut rng = Rng::new(seed, 3);
        let remaining = f64::from(rng.range(EVENT_FIRST[0], EVENT_FIRST[1]));
        Self {
            rng,
            active: None,
            last: None,
            remaining,
        }
    }

    pub(crate) fn frame(&self) -> Option<EventFrame> {
        self.active.as_ref().map(|active| EventFrame {
            kind: active.kind,
            progress: (1.0 - self.remaining / active.kind.duration()) as f32,
            variant: active.variant,
        })
    }

    pub(crate) fn force(&mut self, index: u8) -> bool {
        if let Some(&kind) = EventKind::ALL
            .get(usize::from(index))
            .filter(|_| self.active.is_none())
        {
            self.start(kind);
            true
        } else {
            false
        }
    }

    pub(crate) fn advance(&mut self, mut dt: f64) {
        while dt >= self.remaining {
            dt -= self.remaining;
            if self.active.take().is_some() {
                self.remaining = f64::from(self.rng.range(EVENT_GAP[0], EVENT_GAP[1]));
            } else {
                let mut available = EventKind::ALL
                    .into_iter()
                    .filter(|&kind| Some(kind) != self.last);
                let pick = self.rng.below(if self.last.is_some() { 2 } else { 3 }) as usize;
                self.start(available.nth(pick).expect("event choices are nonempty"));
            }
        }
        self.remaining -= dt;
    }

    fn start(&mut self, kind: EventKind) {
        self.remaining = kind.duration();
        self.last = Some(kind);
        self.active = Some(Active {
            kind,
            variant: self.rng.next(),
        });
    }
}

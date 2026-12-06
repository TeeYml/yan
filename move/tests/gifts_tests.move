#[test_only]
module yan::gifts_tests;

use sui::clock::{Self, Clock};
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::test_scenario::{Self as ts, Scenario};
use yan::gifts::{Self, Account, Bounty, Gift, Yeti};

const BOT: address = @0xB0;
const ANN: address = @0xA;
const BEN: address = @0xB;
const ANN_X: u64 = 111;
const BEN_X: u64 = 222;
const DAY: u64 = 86_400_000;

// Ann has 100 in her account: 10 at once, 25 a week
fun start(to_water: bool): (Scenario, Clock) {
    let mut s = ts::begin(BOT);
    gifts::init_for_testing(s.ctx());
    let c = clock::create_for_testing(s.ctx());
    s.next_tx(ANN);
    gifts::open(coin::mint_for_testing<SUI>(100, s.ctx()), 10, 25, to_water, &c, s.ctx());
    s.next_tx(BOT);
    let mut y = s.take_shared<Yeti>();
    y.link(ANN_X, ANN, s.ctx());
    ts::return_shared(y);
    (s, c)
}
fun toss(s: &mut Scenario, c: &Clock, who: address, from: u64, amount: u64, post: u64) {
    s.next_tx(who);
    let mut y = s.take_shared<Yeti>();
    let mut k = s.take_shared<Account<SUI>>();
    y.send(&mut k, from, BEN_X, amount, post, 0, c, s.ctx());
    ts::return_shared(y);
    ts::return_shared(k);
}
fun worth(s: &mut Scenario, who: address, n: u64) {
    s.next_tx(who);
    let got = s.take_from_sender<Coin<SUI>>();
    assert!(got.value() == n);
    s.return_to_sender(got);
}

#[test]
fun a_gift_waits_until_its_owner_shows_up() {
    let (mut s, c) = start(false);
    toss(&mut s, &c, BOT, ANN_X, 7, 1);
    s.next_tx(BOT);
    let mut y = s.take_shared<Yeti>();
    y.link(BEN_X, BEN, s.ctx());
    y.claim(s.take_shared<Gift<SUI>>(), &c, s.ctx());
    ts::return_shared(y);
    worth(&mut s, BEN, 7);
    c.destroy_for_testing(); s.end();
}
#[test]
fun water_goes_to_the_foundation() {
    let (mut s, c) = start(false);
    s.next_tx(BOT);
    let mut y = s.take_shared<Yeti>();
    let mut k = s.take_shared<Account<SUI>>();
    y.to_water(&mut k, ANN_X, 5, 1, 0, &c, s.ctx());
    assert!(k.left() == 95 && k.spent() == 5);
    ts::return_shared(y); ts::return_shared(k);
    worth(&mut s, gifts::water_fund(), 5);
    c.destroy_for_testing(); s.end();
}
#[test]
fun unclaimed_goes_back() {
    let (mut s, mut c) = start(false);
    toss(&mut s, &c, BOT, ANN_X, 4, 1);
    c.increment_for_testing(14 * DAY);
    s.next_tx(BEN);
    gifts::give_back(s.take_shared<Gift<SUI>>(), &c, s.ctx());
    worth(&mut s, ANN, 4);
    c.destroy_for_testing(); s.end();
}
#[test]
fun unclaimed_becomes_water_if_asked() {
    let (mut s, mut c) = start(true);
    toss(&mut s, &c, BOT, ANN_X, 4, 1);
    c.increment_for_testing(14 * DAY);
    s.next_tx(BEN);
    gifts::give_back(s.take_shared<Gift<SUI>>(), &c, s.ctx());
    worth(&mut s, gifts::water_fund(), 4);
    c.destroy_for_testing(); s.end();
}
#[test]
fun a_new_week_starts_fresh() {
    let (mut s, mut c) = start(false);
    toss(&mut s, &c, BOT, ANN_X, 10, 1);
    toss(&mut s, &c, BOT, ANN_X, 10, 2);
    c.increment_for_testing(7 * DAY);
    toss(&mut s, &c, BOT, ANN_X, 10, 3);
    c.destroy_for_testing(); s.end();
}
#[test]
fun the_owner_can_empty_it() {
    let (mut s, c) = start(false);
    s.next_tx(ANN);
    let mut k = s.take_shared<Account<SUI>>();
    let all = k.withdraw(100, s.ctx());
    assert!(all.burn_for_testing() == 100);
    ts::return_shared(k);
    c.destroy_for_testing(); s.end();
}
#[test, expected_failure(abort_code = gifts::ETooMuchAtOnce)]
fun not_over_the_gift_limit() { let (mut s, c) = start(false); toss(&mut s, &c, BOT, ANN_X, 11, 1); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::ETooMuchThisWeek)]
fun not_over_the_week_limit() { let (mut s, c) = start(false); toss(&mut s, &c, BOT, ANN_X, 10, 1); toss(&mut s, &c, BOT, ANN_X, 10, 2); toss(&mut s, &c, BOT, ANN_X, 6, 3); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::EAlreadyDone)]
fun not_twice_for_one_post() { let (mut s, c) = start(false); toss(&mut s, &c, BOT, ANN_X, 1, 1); toss(&mut s, &c, BOT, ANN_X, 1, 1); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::ENotLinked)]
fun not_on_somebody_elses_word() { let (mut s, c) = start(false); toss(&mut s, &c, BOT, BEN_X, 1, 1); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::ENotTheBot)]
fun only_the_bot_may_send() { let (mut s, c) = start(false); toss(&mut s, &c, BEN, ANN_X, 1, 1); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::EPaused)]
fun paused_means_paused() {
    let (mut s, c) = start(false);
    s.next_tx(ANN);
    let mut k = s.take_shared<Account<SUI>>();
    k.set_limits(10, 25, false, true, s.ctx());
    ts::return_shared(k);
    toss(&mut s, &c, BOT, ANN_X, 1, 1);
    c.destroy_for_testing(); s.end();
}
#[test, expected_failure(abort_code = gifts::ENotYours)]
fun others_cannot_empty_it() { let (mut s, c) = start(false); s.next_tx(BEN); let mut k = s.take_shared<Account<SUI>>(); let x = k.withdraw(1, s.ctx()); x.burn_for_testing(); ts::return_shared(k); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::EAlreadyLinked)]
fun the_bot_cannot_move_a_link() { let (mut s, c) = start(false); s.next_tx(BOT); let mut y = s.take_shared<Yeti>(); y.link(ANN_X, BEN, s.ctx()); ts::return_shared(y); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::ETooEarly)]
fun not_back_too_early() { let (mut s, c) = start(false); toss(&mut s, &c, BOT, ANN_X, 1, 1); s.next_tx(BEN); gifts::give_back(s.take_shared<Gift<SUI>>(), &c, s.ctx()); c.destroy_for_testing(); s.end(); }

#[test]
fun straight_from_a_wallet() {
    let (mut s, c) = start(false);
    s.next_tx(ANN);
    gifts::gift(coin::mint_for_testing<SUI>(6, s.ctx()), BEN_X, false, &c, s.ctx());
    s.next_tx(BOT);
    let mut y = s.take_shared<Yeti>();
    y.link(BEN_X, BEN, s.ctx());
    y.claim(s.take_shared<Gift<SUI>>(), &c, s.ctx());
    ts::return_shared(y);
    worth(&mut s, BEN, 6);
    c.destroy_for_testing(); s.end();
}
#[test]
fun the_sender_may_take_it_back() {
    let (mut s, c) = start(true);
    toss(&mut s, &c, BOT, ANN_X, 4, 1);
    s.next_tx(ANN);
    gifts::take_back(s.take_shared<Gift<SUI>>(), s.ctx());
    worth(&mut s, ANN, 4);
    c.destroy_for_testing(); s.end();
}
#[test]
fun the_bot_may_undo_for_the_sender() {
    let (mut s, c) = start(false);
    toss(&mut s, &c, BOT, ANN_X, 4, 1);
    s.next_tx(BOT);
    let y = s.take_shared<Yeti>();
    y.undo(s.take_shared<Gift<SUI>>(), ANN_X, s.ctx());
    ts::return_shared(y);
    worth(&mut s, ANN, 4);
    c.destroy_for_testing(); s.end();
}
#[test, expected_failure(abort_code = gifts::ENotYours)]
fun others_cannot_take_it_back() { let (mut s, c) = start(false); toss(&mut s, &c, BOT, ANN_X, 4, 1); s.next_tx(BEN); gifts::take_back(s.take_shared<Gift<SUI>>(), s.ctx()); c.destroy_for_testing(); s.end(); }
#[test, expected_failure(abort_code = gifts::ENotLinked)]
fun the_bot_cannot_undo_for_a_stranger() { let (mut s, c) = start(false); toss(&mut s, &c, BOT, ANN_X, 4, 1); s.next_tx(BOT); let mut y = s.take_shared<Yeti>(); y.link(BEN_X, BEN, s.ctx()); y.undo(s.take_shared<Gift<SUI>>(), BEN_X, s.ctx()); ts::return_shared(y); c.destroy_for_testing(); s.end(); }

fun post_bounty_helper(s: &mut Scenario, c: &Clock, amount: u64, topic: vector<u8>, post: u64) {
    s.next_tx(BOT);
    let mut y = s.take_shared<Yeti>();
    let mut k = s.take_shared<Account<SUI>>();
    y.post_bounty(&mut k, ANN_X, amount, topic, post, 0, c, s.ctx());
    ts::return_shared(y);
    ts::return_shared(k);
}

#[test]
fun bounty_awards_directly_when_winner_is_linked() {
    let (mut s, c) = start(false);
    post_bounty_helper(&mut s, &c, 8, b"best knit meme", 10);
    s.next_tx(BOT);
    let mut y = s.take_shared<Yeti>();
    y.link(BEN_X, BEN, s.ctx());
    let mut b = s.take_shared<Bounty<SUI>>();
    assert!(b.bounty_amount() == 8 && !b.bounty_awarded());
    y.award_bounty(&mut b, ANN_X, BEN_X, &c, s.ctx());
    assert!(b.bounty_amount() == 0 && b.bounty_awarded());
    ts::return_shared(b);
    ts::return_shared(y);
    worth(&mut s, BEN, 8);
    c.destroy_for_testing(); s.end();
}

#[test]
fun bounty_creates_claimable_gift_for_unlinked_winner() {
    let (mut s, c) = start(false);
    post_bounty_helper(&mut s, &c, 6, b"fix the scarf bug", 11);
    s.next_tx(BOT);
    let y = s.take_shared<Yeti>();
    let mut b = s.take_shared<Bounty<SUI>>();
    y.award_bounty(&mut b, ANN_X, BEN_X, &c, s.ctx());
    assert!(b.bounty_awarded());
    ts::return_shared(b);
    ts::return_shared(y);
    // Ben links later and claims the gift created by award_bounty
    s.next_tx(BOT);
    let mut y2 = s.take_shared<Yeti>();
    y2.link(BEN_X, BEN, s.ctx());
    y2.claim(s.take_shared<Gift<SUI>>(), &c, s.ctx());
    ts::return_shared(y2);
    worth(&mut s, BEN, 6);
    c.destroy_for_testing(); s.end();
}

#[test]
fun bounty_can_be_refunded_by_poster_or_bot() {
    let (mut s, c) = start(false);
    post_bounty_helper(&mut s, &c, 5, b"no winners", 12);
    s.next_tx(ANN);
    let y = s.take_shared<Yeti>();
    let mut b = s.take_shared<Bounty<SUI>>();
    y.refund_bounty(&mut b, ANN_X, s.ctx());
    assert!(b.bounty_awarded() && b.bounty_amount() == 0);
    ts::return_shared(b);
    ts::return_shared(y);
    worth(&mut s, ANN, 5);
    c.destroy_for_testing(); s.end();
}

#[test, expected_failure(abort_code = gifts::EAlreadyDone)]
fun bounty_respects_once_per_post() {
    let (mut s, c) = start(false);
    post_bounty_helper(&mut s, &c, 5, b"dup", 13);
    post_bounty_helper(&mut s, &c, 5, b"dup", 13);
    c.destroy_for_testing(); s.end();
}

#[test, expected_failure(abort_code = gifts::ETooMuchAtOnce)]
fun bounty_respects_per_gift_limit() {
    let (mut s, c) = start(false);
    post_bounty_helper(&mut s, &c, 11, b"too big", 14);
    c.destroy_for_testing(); s.end();
}

#[test, expected_failure(abort_code = gifts::ENotYours)]
fun stranger_cannot_award_or_refund_bounty() {
    let (mut s, c) = start(false);
    post_bounty_helper(&mut s, &c, 5, b"mine", 15);
    s.next_tx(BEN);
    let y = s.take_shared<Yeti>();
    let mut b = s.take_shared<Bounty<SUI>>();
    y.award_bounty(&mut b, BEN_X, BEN_X, &c, s.ctx());
    ts::return_shared(b);
    ts::return_shared(y);
    c.destroy_for_testing(); s.end();
}

#[test, expected_failure(abort_code = gifts::EBountyClosed)]
fun bounty_cannot_be_awarded_twice() {
    let (mut s, c) = start(false);
    post_bounty_helper(&mut s, &c, 5, b"once", 16);
    s.next_tx(BOT);
    let y = s.take_shared<Yeti>();
    let mut b = s.take_shared<Bounty<SUI>>();
    y.award_bounty(&mut b, ANN_X, BEN_X, &c, s.ctx());
    y.award_bounty(&mut b, ANN_X, BEN_X, &c, s.ctx());
    ts::return_shared(b);
    ts::return_shared(y);
    c.destroy_for_testing(); s.end();
}

/// Gifts on X. You keep some money in an account here, and a yeti sends it when you tag him.
///
/// The bot is a server, and servers get hacked and confused. So the limits live here:
/// it can never take more than the owner allows per gift and per week, never twice for one post,
/// never for an X account that is not linked to the owner, and it can never keep anything:
/// money leaves an account only as a gift, as water, or back to the owner.
module yan::gifts;

use sui::balance::Balance;
use sui::clock::Clock;
use sui::coin::{Self, Coin};
use sui::event;
use sui::table::{Self, Table};

/// Lofi Foundation clean-water fund address (donate.lofifoundation.com)
const WATER: address = @0xb1a99b2135e594ed62506352a79362a146dda11398cacb187cb42533b66ce69c;
const WEEK_MS: u64 = 604_800_000;
const GIFT_LASTS_MS: u64 = 1_209_600_000; // 14 days

const ENotTheBot: u64 = 0;
const ENotYours: u64 = 1;
const EPaused: u64 = 2;
const ETooMuchAtOnce: u64 = 3;
const ETooMuchThisWeek: u64 = 4;
const ENotEnough: u64 = 5;
const EAlreadyDone: u64 = 6;
const ENotLinked: u64 = 7;
const ETooEarly: u64 = 8;
const ENothing: u64 = 9;
const ETooLate: u64 = 10;
const EAlreadyLinked: u64 = 11;
const EBountyClosed: u64 = 12;

/// Lets its holder change which key the bot uses
public struct Boss has key, store { id: UID }

/// Shared. Who the bot is, which X account belongs to which wallet, which posts were already served
public struct Yeti has key {
    id: UID,
    bot: address,
    links: Table<u64, address>, // X account number (not the @name, names change hands) -> wallet
    names: Table<address, u64>,
    served: Table<Post, bool>,
}
/// One post can hold a few orders: "1 sui to @a and @b"
public struct Post has copy, drop, store { id: u64, part: u8 }

/// Money somebody set aside for the yeti to send. Shared, so the bot can reach it, but only within the limits its owner set
public struct Account<phantom T> has key {
    id: UID,
    owner: address,
    money: Balance<T>,
    per_gift: u64,
    per_week: u64,
    week_from: u64,
    week_spent: u64,
    paused: bool,
    unclaimed_to_water: bool,
}

/// Money on its way to an X account that may not have a wallet yet
public struct Gift<phantom T> has key {
    id: UID,
    from: address,
    to: u64,
    money: Balance<T>,
    until: u64,
    unclaimed_to_water: bool,
}

/// Money locked for a community bounty on X. Awarded to a winner (or a claimable Gift if unlinked) or refunded to the poster.
public struct Bounty<phantom T> has key {
    id: UID,
    poster: address,
    poster_x: u64,
    money: Balance<T>,
    topic: vector<u8>,
    post: u64,
    unclaimed_to_water: bool,
    awarded: bool,
}

public struct Linked has copy, drop { x: u64, wallet: address }
public struct Opened has copy, drop { account: ID, owner: address }
public struct Sent has copy, drop { gift: ID, from: address, to: u64, amount: u64, post: u64 }
public struct Claimed has copy, drop { gift: ID, to: u64, wallet: address, amount: u64 }
public struct Returned has copy, drop { gift: ID, amount: u64, to_water: bool }
public struct Water has copy, drop { from: address, amount: u64, post: u64 }
public struct BountyPosted has copy, drop { bounty: ID, poster: address, poster_x: u64, amount: u64, topic: vector<u8>, post: u64 }
public struct BountyAwarded has copy, drop { bounty: ID, winner_x: u64, amount: u64, direct: bool, gift: Option<ID> }
public struct BountyRefunded has copy, drop { bounty: ID, poster: address, amount: u64 }

fun init(ctx: &mut TxContext) {
    transfer::share_object(Yeti { id: object::new(ctx), bot: ctx.sender(), links: table::new(ctx), names: table::new(ctx), served: table::new(ctx) });
    transfer::transfer(Boss { id: object::new(ctx) }, ctx.sender());
}

public fun change_bot(_: &Boss, yeti: &mut Yeti, bot: address) { yeti.bot = bot; }

// ---- who is who

/// The bot vouches that the owner of this wallet signed in to this X account.
/// Once linked, only the wallet itself can undo it, so a stolen bot key cannot point somebody's gifts elsewhere.
public fun link(yeti: &mut Yeti, x: u64, wallet: address, ctx: &TxContext) {
    assert!(ctx.sender() == yeti.bot, ENotTheBot);
    assert!(!yeti.links.contains(x) && !yeti.names.contains(wallet), EAlreadyLinked);
    yeti.links.add(x, wallet);
    yeti.names.add(wallet, x);
    event::emit(Linked { x, wallet });
}
public fun unlink(yeti: &mut Yeti, ctx: &TxContext) {
    assert!(yeti.names.contains(ctx.sender()), ENotLinked);
    let x = yeti.names.remove(ctx.sender());
    yeti.links.remove(x);
}

// ---- the owner's side

public fun open<T>(money: Coin<T>, per_gift: u64, per_week: u64, unclaimed_to_water: bool, clock: &Clock, ctx: &mut TxContext) {
    let account = Account<T> { id: object::new(ctx), owner: ctx.sender(), money: money.into_balance(), per_gift, per_week, week_from: clock.timestamp_ms(), week_spent: 0, paused: false, unclaimed_to_water };
    event::emit(Opened { account: object::id(&account), owner: ctx.sender() });
    transfer::share_object(account);
}
/// Anybody may put money in
public fun add<T>(account: &mut Account<T>, money: Coin<T>) { account.money.join(money.into_balance()); }
public fun withdraw<T>(account: &mut Account<T>, amount: u64, ctx: &mut TxContext): Coin<T> {
    assert!(ctx.sender() == account.owner, ENotYours);
    assert!(account.money.value() >= amount, ENotEnough);
    coin::from_balance(account.money.split(amount), ctx)
}
public fun set_limits<T>(account: &mut Account<T>, per_gift: u64, per_week: u64, unclaimed_to_water: bool, paused: bool, ctx: &TxContext) {
    assert!(ctx.sender() == account.owner, ENotYours);
    account.per_gift = per_gift;
    account.per_week = per_week;
    account.unclaimed_to_water = unclaimed_to_water;
    account.paused = paused;
}

// ---- the bot's side

/// Every order goes through here. `x` is the account that wrote the post.
fun take<T>(yeti: &mut Yeti, account: &mut Account<T>, x: u64, amount: u64, post: u64, part: u8, clock: &Clock, ctx: &TxContext): Balance<T> {
    assert!(ctx.sender() == yeti.bot, ENotTheBot);
    assert!(yeti.links.contains(x) && yeti.links[x] == account.owner, ENotLinked);
    let key = Post { id: post, part };
    assert!(!yeti.served.contains(key), EAlreadyDone);
    yeti.served.add(key, true);
    assert!(!account.paused, EPaused);
    assert!(amount > 0, ENothing);
    assert!(amount <= account.per_gift, ETooMuchAtOnce);
    let now = clock.timestamp_ms();
    if (now >= account.week_from + WEEK_MS) { account.week_from = now; account.week_spent = 0; };
    assert!(account.week_spent <= account.per_week && amount <= account.per_week - account.week_spent, ETooMuchThisWeek);
    assert!(account.money.value() >= amount, ENotEnough);
    account.week_spent = account.week_spent + amount;
    account.money.split(amount)
}
public fun send<T>(yeti: &mut Yeti, account: &mut Account<T>, from_x: u64, to_x: u64, amount: u64, post: u64, part: u8, clock: &Clock, ctx: &mut TxContext) {
    let money = take(yeti, account, from_x, amount, post, part, clock, ctx);
    let gift = Gift<T> { id: object::new(ctx), from: account.owner, to: to_x, money, until: clock.timestamp_ms() + GIFT_LASTS_MS, unclaimed_to_water: account.unclaimed_to_water };
    event::emit(Sent { gift: object::id(&gift), from: gift.from, to: to_x, amount, post });
    transfer::share_object(gift);
}
public fun to_water<T>(yeti: &mut Yeti, account: &mut Account<T>, from_x: u64, amount: u64, post: u64, part: u8, clock: &Clock, ctx: &mut TxContext) {
    let money = take(yeti, account, from_x, amount, post, part, clock, ctx);
    event::emit(Water { from: account.owner, amount, post });
    transfer::public_transfer(coin::from_balance(money, ctx), WATER);
}

// ---- without the bot

/// From your own wallet straight to an X account. It waits there like any other gift.
public fun gift<T>(money: Coin<T>, to_x: u64, unclaimed_to_water: bool, clock: &Clock, ctx: &mut TxContext) {
    assert!(money.value() > 0, ENothing);
    let gift = Gift<T> { id: object::new(ctx), from: ctx.sender(), to: to_x, money: money.into_balance(), until: clock.timestamp_ms() + GIFT_LASTS_MS, unclaimed_to_water };
    event::emit(Sent { gift: object::id(&gift), from: gift.from, to: to_x, amount: gift.money.value(), post: 0 });
    transfer::share_object(gift);
}

// ---- the gift's side

/// Changed your mind? As long as nobody claimed it, the sender can take it back
public fun take_back<T>(gift: Gift<T>, ctx: &mut TxContext) {
    assert!(ctx.sender() == gift.from, ENotYours);
    back(gift, ctx);
}
/// The same, when the sender asks the bot in a post. It can only go home to the sender.
public fun undo<T>(yeti: &Yeti, gift: Gift<T>, from_x: u64, ctx: &mut TxContext) {
    assert!(ctx.sender() == yeti.bot, ENotTheBot);
    assert!(yeti.links.contains(from_x) && yeti.links[from_x] == gift.from, ENotLinked);
    back(gift, ctx);
}
fun back<T>(gift: Gift<T>, ctx: &mut TxContext) {
    let Gift { id, from, to: _, money, until: _, unclaimed_to_water: _ } = gift;
    event::emit(Returned { gift: id.to_inner(), amount: money.value(), to_water: false });
    id.delete();
    transfer::public_transfer(coin::from_balance(money, ctx), from);
}

/// Anybody may press the button and pay the fee: it only ever goes to the wallet linked to that X account.
/// So the bot can do it for people who have no SUI yet.
public fun claim<T>(yeti: &Yeti, gift: Gift<T>, clock: &Clock, ctx: &mut TxContext) {
    assert!(yeti.links.contains(gift.to), ENotLinked);
    assert!(clock.timestamp_ms() < gift.until, ETooLate);
    let Gift { id, from: _, to, money, until: _, unclaimed_to_water: _ } = gift;
    let wallet = yeti.links[to];
    event::emit(Claimed { gift: id.to_inner(), to, wallet, amount: money.value() });
    id.delete();
    transfer::public_transfer(coin::from_balance(money, ctx), wallet);
}
/// After 14 days, again for anybody to press: back to the sender, or to water if the sender chose that
public fun give_back<T>(gift: Gift<T>, clock: &Clock, ctx: &mut TxContext) {
    assert!(clock.timestamp_ms() >= gift.until, ETooEarly);
    let Gift { id, from, to: _, money, until: _, unclaimed_to_water } = gift;
    event::emit(Returned { gift: id.to_inner(), amount: money.value(), to_water: unclaimed_to_water });
    id.delete();
    transfer::public_transfer(coin::from_balance(money, ctx), if (unclaimed_to_water) WATER else from);
}

// ---- community bounties

/// Lock funds from an Account into a shared Bounty. Respects per-gift & weekly limits and once-per-post deduplication.
public fun post_bounty<T>(yeti: &mut Yeti, account: &mut Account<T>, from_x: u64, amount: u64, topic: vector<u8>, post: u64, part: u8, clock: &Clock, ctx: &mut TxContext) {
    let money = take(yeti, account, from_x, amount, post, part, clock, ctx);
    let bounty = Bounty<T> { id: object::new(ctx), poster: account.owner, poster_x: from_x, money, topic, post, unclaimed_to_water: account.unclaimed_to_water, awarded: false };
    event::emit(BountyPosted { bounty: object::id(&bounty), poster: bounty.poster, poster_x: from_x, amount, topic: bounty.topic, post });
    transfer::share_object(bounty);
}

/// Pay a locked bounty to `winner_x`. Sends directly if the winner already linked a wallet,
/// or creates a claimable Gift<T> waiting for `winner_x` if they haven't linked one yet.
public fun award_bounty<T>(yeti: &Yeti, bounty: &mut Bounty<T>, poster_x: u64, winner_x: u64, clock: &Clock, ctx: &mut TxContext) {
    assert!(!bounty.awarded, EBountyClosed);
    let sender = ctx.sender();
    let authorized = if (sender == bounty.poster) {
        true
    } else if (sender == yeti.bot) {
        poster_x == bounty.poster_x && yeti.links.contains(poster_x) && yeti.links[poster_x] == bounty.poster
    } else {
        false
    };
    assert!(authorized, ENotYours);
    let amount = bounty.money.value();
    assert!(amount > 0, ENothing);
    bounty.awarded = true;
    let money = bounty.money.withdraw_all();
    if (yeti.links.contains(winner_x)) {
        let wallet = yeti.links[winner_x];
        event::emit(BountyAwarded { bounty: object::id(bounty), winner_x, amount, direct: true, gift: option::none() });
        transfer::public_transfer(coin::from_balance(money, ctx), wallet);
    } else {
        let gift = Gift<T> { id: object::new(ctx), from: bounty.poster, to: winner_x, money, until: clock.timestamp_ms() + GIFT_LASTS_MS, unclaimed_to_water: bounty.unclaimed_to_water };
        let gift_id = object::id(&gift);
        event::emit(Sent { gift: gift_id, from: gift.from, to: winner_x, amount, post: bounty.post });
        event::emit(BountyAwarded { bounty: object::id(bounty), winner_x, amount, direct: false, gift: option::some(gift_id) });
        transfer::share_object(gift);
    }
}

/// Return an unclaimed bounty back to its poster.
public fun refund_bounty<T>(yeti: &Yeti, bounty: &mut Bounty<T>, poster_x: u64, ctx: &mut TxContext) {
    assert!(!bounty.awarded, EBountyClosed);
    let sender = ctx.sender();
    let authorized = if (sender == bounty.poster) {
        true
    } else if (sender == yeti.bot) {
        poster_x == bounty.poster_x && yeti.links.contains(poster_x) && yeti.links[poster_x] == bounty.poster
    } else {
        false
    };
    assert!(authorized, ENotYours);
    let amount = bounty.money.value();
    assert!(amount > 0, ENothing);
    bounty.awarded = true;
    let money = bounty.money.withdraw_all();
    event::emit(BountyRefunded { bounty: object::id(bounty), poster: bounty.poster, amount });
    transfer::public_transfer(coin::from_balance(money, ctx), bounty.poster);
}

// ---- reading
public fun wallet_of(yeti: &Yeti, x: u64): Option<address> { if (yeti.links.contains(x)) option::some(yeti.links[x]) else option::none() }
public fun left<T>(account: &Account<T>): u64 { account.money.value() }
public fun spent<T>(account: &Account<T>): u64 { account.week_spent }
public fun bounty_amount<T>(bounty: &Bounty<T>): u64 { bounty.money.value() }
public fun bounty_awarded<T>(bounty: &Bounty<T>): bool { bounty.awarded }
public fun water_fund(): address { WATER }

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(ctx) }

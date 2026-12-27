// SPDX-License-Identifier: MIT
// Test cases for signature-replay.yml. Not meant to be deployed.
pragma solidity ^0.8.20;

contract SignatureReplayCases {
    using ECDSA for bytes32;
    using BitMaps for BitMaps.BitMap;
    using Counters for Counters.Counter;

    enum Status {
        None,
        Done
    }

    struct Account {
        uint256 nonce;
        uint256 credit;
    }

    struct Order {
        address owner;
        uint256 amount;
        Status status;
    }

    error BadSignature();

    uint256 public sharedNonce;
    mapping(address => uint256) public nonces;
    mapping(address => uint256) public credit;
    mapping(address => uint256) public visits;
    mapping(address => bool) public known;
    mapping(address => bool) public paused;
    mapping(address => uint256) public lastUsed;
    mapping(uint256 => bytes32) public contentHash;
    mapping(address => bool) public claimed;
    mapping(address => Account) public accounts;
    mapping(address => mapping(uint256 => Status)) public states;
    mapping(bytes32 => Status) public status;
    mapping(bytes32 => uint256) public filledAt;
    mapping(bytes32 => bool) public usedSignatures;
    mapping(bytes32 => bool) public usedSigs;
    mapping(uint256 => bool) public used;
    mapping(uint256 => bool) public executed;
    mapping(uint256 => bool) public processed;
    mapping(uint256 => bool) public redeemed;
    mapping(uint256 => bool) public minted;
    mapping(address => mapping(uint256 => uint256)) public nonceBitmap;
    mapping(bytes32 => bool) public pending;
    mapping(uint256 => Order) public orders;
    mapping(address => Counters.Counter) private _nonces;
    BitMaps.BitMap private _usedNonces;
    BitMaps.BitMap private _used;

    // ---- Broken: nothing is used up ----

    function nothingIsUsedUp(address owner, uint256 amount, uint8 v, bytes32 r, bytes32 s) external {
        bytes32 digest = _digest(owner, amount, 0);
        // ruleid: signature-can-be-replayed
        require(owner == ecrecover(digest, v, r, s) && owner != address(0), "bad signature");
        credit[owner] += amount;
    }

    // The nonce is in the message, but it never changes.
    function nonceIsOnlyRead(address owner, uint256 amount, bytes calldata signature) external {
        uint256 current = nonces[owner];
        bytes32 digest = _digest(owner, amount, current);
        // ruleid: signature-can-be-replayed
        require(ECDSA.recover(digest, signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    // Works as often as you like until the deadline.
    function onlyADeadline(address owner, uint256 amount, uint256 deadline, bytes calldata signature) external {
        require(block.timestamp <= deadline, "expired");
        bytes32 digest = _digest(owner, amount, deadline);
        digest = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
        // ruleid: signature-can-be-replayed
        require(digest.recover(signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function aCounterIsNoNonce(address owner, uint256 amount, bytes32 message, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        require(message.recover(signature) == owner, "bad signature");
        visits[owner]++;
        credit[owner] += amount;
    }

    function aFlagIsNoMark(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        (address signer,) = ECDSA.tryRecover(_digest(owner, amount, 0), signature);
        require(signer == owner && owner != address(0), "bad signature");
        known[owner] = true;
        credit[owner] += amount;
    }

    // These are written to on every call, and nothing asks them whether the signature is new.
    function aSettingIsNoMark(address owner, bool value, bytes32 digest, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        require(digest.recover(signature) == owner, "bad signature");
        paused[owner] = value;
    }

    function aTimeIsNoMark(address owner, uint256 amount, bytes32 digest, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        require(digest.recover(signature) == owner, "bad signature");
        lastUsed[owner] = block.timestamp;
        credit[owner] += amount;
    }

    function aStoredHashIsNoMark(address owner, uint256 id, bytes32 newHash, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        require(newHash.recover(signature) == owner, "bad signature");
        contentHash[id] = newHash;
    }

    // ecrecover() accepts a second form of every signature, and that one isn't marked.
    function onlyTheSignatureIsMarked(address owner, uint256 amount, uint8 v, bytes32 r, bytes32 s) external {
        bytes32 id = keccak256(abi.encode(v, r, s));
        require(!usedSignatures[id], "already used");
        usedSignatures[id] = true;
        // ruleid: signature-can-be-replayed
        address signer = ecrecover(_digest(owner, amount, 0), v, r, s);
        require(signer == owner && owner != address(0), "bad signature");
        credit[owner] += amount;
    }

    function onlyTheSigIsMarked(address owner, uint256 amount, bytes32 orderHash, bytes calldata sig) external {
        require(!usedSigs[keccak256(sig)], "already used");
        usedSigs[keccak256(sig)] = true;
        // ruleid: signature-can-be-replayed
        require(orderHash.recover(sig) == owner, "bad signature");
        credit[owner] += amount;
    }

    // Looks the nonce up and forgets to mark it.
    function nonceIsLookedUp(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!_isUsedNonce(id), "already used");
        // ruleid: signature-can-be-replayed
        address signer = MessageHashUtils
            .toEthSignedMessageHash(_digest(owner, amount, id))
            .recover(signature);
        require(signer == owner, "bad signature");
        credit[owner] += amount;
    }

    function walletOrPerson(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        require(SignatureChecker.isValidSignatureNow(owner, _digest(owner, amount, 0), signature), "bad signature");
        credit[owner] += amount;
    }

    function walletOnly(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        bytes4 answer = IERC1271(owner).isValidSignature(_digest(owner, amount, 0), signature);
        require(answer == IERC1271.isValidSignature.selector, "bad signature");
        credit[owner] += amount;
    }

    function walletOnlyThroughALibrary(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        bool valid = SignatureChecker.isValidERC1271SignatureNow(owner, _digest(owner, amount, 0), signature);
        require(valid, "bad signature");
        credit[owner] += amount;
    }

    // ---- Broken: the check sits in a helper, and nobody uses anything up ----

    function helperSaysYes(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        require(_isSignedBy(owner, _digest(owner, amount, 0), signature), "bad signature");
        credit[owner] += amount;
    }

    function helperSaysNo(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        if (!_isSignedBy(owner, _digest(owner, amount, 0), signature)) revert BadSignature();
        credit[owner] += amount;
    }

    function helperSaysWho(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        require(owner == _signerOf(_digest(owner, amount, 0), signature), "bad signature");
        credit[owner] += amount;
    }

    function helperSaysSomebodyElse(address owner, uint256 amount, bytes calldata signature) external {
        // ruleid: signature-can-be-replayed
        if (owner != _signerOf(_digest(owner, amount, 0), signature)) revert BadSignature();
        credit[owner] += amount;
    }

    // ---- Correct: a nonce goes up ----

    function nonceInsideTheMessage(address owner, uint256 amount, uint8 v, bytes32 r, bytes32 s) external {
        bytes32 digest = _digest(owner, amount, nonces[owner]++);
        // ok: signature-can-be-replayed
        address signer = ecrecover(digest, v, r, s);
        require(signer == owner && owner != address(0), "bad signature");
        credit[owner] += amount;
    }

    function nonceGoesUpFirst(address owner, uint256 amount, bytes calldata signature) external {
        bytes32 digest = _digest(owner, amount, ++nonces[owner]);
        // ok: signature-can-be-replayed
        require(digest.recover(signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function nonceGoesUpLater(address owner, uint256 amount, bytes calldata signature) external {
        // ok: signature-can-be-replayed
        require(_isSignedBy(owner, _digest(owner, amount, nonces[owner]), signature), "bad signature");
        nonces[owner] += 1;
        credit[owner] += amount;
    }

    function oneNonceForEverybody(address owner, uint256 amount, bytes calldata signature) external {
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, sharedNonce), signature) == owner, "bad signature");
        sharedNonce = sharedNonce + 1;
        credit[owner] += amount;
    }

    function nonceInAStruct(address signer, uint256 amount, bytes calldata signature) external {
        uint256 current = accounts[signer].nonce;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(signer, amount, current), signature) == signer, "bad signature");
        accounts[signer].nonce = current + 1;
        accounts[signer].credit += amount;
    }

    function nonceInAnotherFunction(address owner, uint256 amount, bytes calldata signature) external {
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, _useNonce(owner)), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function nonceIsConsumed(address owner, uint256 amount, bytes calldata signature) external {
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, _consumeNonce(owner)), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    // OpenZeppelin has this one for a nonce that the caller sends along.
    function nonceIsComparedAndUsed(address owner, uint256 amount, uint256 nonce, bytes calldata signature) external {
        _useCheckedNonce(owner, nonce);
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, nonce), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function nonceIsIncremented(address owner, uint256 amount, bytes calldata signature) external {
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, _incrementNonce(owner)), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function nonceInACounter(address owner, uint256 amount, bytes calldata signature) external {
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, _nonces[owner].value), signature) == owner, "bad signature");
        _nonces[owner].increment();
        credit[owner] += amount;
    }

    // ---- Correct: the message, its nonce or the claim is marked ----

    function nonceIsMarked(address owner, uint256 amount, uint256 salt, bytes calldata signature) external {
        uint256 theirNonce = salt;
        require(states[owner][theirNonce] == Status.None, "already used");
        states[owner][theirNonce] = Status.Done;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, theirNonce), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function digestIsMarked(address owner, uint256 amount, uint256 salt, bytes calldata signature) external {
        bytes32 digest = _digest(owner, amount, salt);
        require(status[digest] == Status.None, "already used");
        status[digest] = Status.Done;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(digest, signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function hashIsMarkedWithATime(address owner, uint256 amount, uint256 salt, bytes calldata signature) external {
        bytes32 orderHash = _digest(owner, amount, salt);
        require(filledAt[orderHash] == 0, "already used");
        filledAt[orderHash] = block.timestamp;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(orderHash, signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function idIsUsed(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!used[id], "already used");
        used[id] = true;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function idIsExecuted(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!executed[id], "already used");
        executed[id] = true;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function idIsProcessed(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!processed[id], "already used");
        processed[id] = true;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function idIsRedeemed(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!redeemed[id], "already used");
        redeemed[id] = true;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function idIsMinted(address owner, uint256 id, bytes calldata signature) external {
        require(!minted[id], "already used");
        minted[id] = true;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, 1, id), signature) == owner, "bad signature");
        credit[owner] += 1;
    }

    function onlyOneClaimEach(address owner, uint256 amount, bytes calldata signature) external {
        require(!claimed[owner], "already used");
        claimed[owner] = true;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, 0), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function nonceInABitmap(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!_usedNonces.get(id), "already used");
        _usedNonces.set(id);
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function nonceIsOneBit(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        uint256 bit = 1 << (id & 0xff);
        require(nonceBitmap[owner][id >> 8] & bit == 0, "already used");
        nonceBitmap[owner][id >> 8] |= bit;
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    // Permit2 does it like this.
    function nonceIsAFlippedBit(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        uint256 bit = 1 << (id & 0xff);
        uint256 flipped = nonceBitmap[owner][id >> 8] ^= bit;
        require(flipped & bit != 0, "already used");
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function idInABitmap(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!_used.get(id), "already used");
        _used.set(id);
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    function openZeppelinBitmap(address owner, uint256 amount, uint256 id, bytes calldata signature) external {
        require(!BitMaps.get(_used, id), "already used");
        BitMaps.set(_used, id);
        // ok: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, id), signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    // ---- Correct: these only answer a question. Whoever calls them has to use the signature up. ----

    function _signerOf(bytes32 digest, bytes calldata signature) internal pure returns (address) {
        // ok: signature-can-be-replayed
        return digest.recover(signature);
    }

    function _isSignedBy(address signer, bytes32 digest, bytes calldata signature) private view returns (bool) {
        // ok: signature-can-be-replayed
        return SignatureChecker.isValidSignatureNow(signer, digest, signature);
    }

    function _digest(address owner, uint256 amount, uint256 salt) internal view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), owner, amount, salt));
    }

    function _isUsedNonce(uint256 id) internal view returns (bool) {
        return _usedNonces.get(id);
    }

    function _useNonce(address owner) internal returns (uint256) {
        return nonces[owner]++;
    }

    function _useCheckedNonce(address owner, uint256 nonce) internal {
        require(nonce == nonces[owner]++, "wrong nonce");
    }

    function _consumeNonce(address owner) internal returns (uint256) {
        return nonces[owner]++;
    }

    function _incrementNonce(address owner) internal returns (uint256) {
        return nonces[owner]++;
    }

    function rescue(Vault vault, address token) external {
        // ok: signature-can-be-replayed
        vault.recover(token);
    }

    // ---- Known misses ----

    // The nonce goes up, but it isn't in the message.
    function nonceIsNotSigned(address owner, uint256 amount, bytes calldata signature) external {
        // todoruleid: signature-can-be-replayed
        require(ECDSA.recover(_digest(owner, amount, 0), signature) == owner, "bad signature");
        nonces[owner]++;
        credit[owner] += amount;
    }

    // recover() is only recognised on ECDSA, or on a name with hash, digest or message in it.
    function anotherNameForTheMessage(address owner, uint256 amount, bytes32 order, bytes calldata signature) external {
        // todoruleid: signature-can-be-replayed
        require(order.recover(signature) == owner, "bad signature");
        credit[owner] += amount;
    }

    // ---- Known false alarms ----

    function orderIsClosed(uint256 id, bytes calldata signature) external {
        Order storage order = orders[id];
        require(order.status == Status.None, "already done");
        order.status = Status.Done;
        // todook: signature-can-be-replayed
        require(ECDSA.recover(_digest(order.owner, order.amount, id), signature) == order.owner, "bad signature");
        credit[order.owner] += order.amount;
    }

    function messageWasWaiting(address owner, uint256 amount, uint256 salt, bytes calldata signature) external {
        bytes32 digest = _digest(owner, amount, salt);
        require(pending[digest], "not expected");
        delete pending[digest];
        // todook: signature-can-be-replayed
        require(ECDSA.recover(digest, signature) == owner, "bad signature");
        credit[owner] += amount;
    }
}

interface Vault {
    function recover(address token) external;
}

interface IERC1271 {
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

library ECDSA {
    function recover(bytes32 digest, bytes calldata signature) internal pure returns (address signer) {
        // ok: signature-can-be-replayed
        (signer,) = tryRecover(digest, signature);
        require(signer != address(0), "bad signature");
    }

    function tryRecover(bytes32 digest, bytes calldata signature) internal pure returns (address, bool) {
        if (signature.length != 65) return (address(0), false);
        // ok: signature-can-be-replayed
        address signer = ecrecover(digest, uint8(signature[64]), bytes32(signature[:32]), bytes32(signature[32:64]));
        return (signer, signer != address(0));
    }
}

library SignatureChecker {
    function isValidSignatureNow(address signer, bytes32 digest, bytes calldata signature)
        internal
        view
        returns (bool)
    {
        if (signer.code.length == 0) return ECDSA.recover(digest, signature) == signer;
        return isValidERC1271SignatureNow(signer, digest, signature);
    }

    function isValidERC1271SignatureNow(address signer, bytes32 digest, bytes calldata signature)
        internal
        view
        returns (bool)
    {
        // ok: signature-can-be-replayed
        return IERC1271(signer).isValidSignature(digest, signature) == IERC1271.isValidSignature.selector;
    }
}

library MessageHashUtils {
    function toEthSignedMessageHash(bytes32 digest) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
    }
}

library Counters {
    struct Counter {
        uint256 value;
    }

    function increment(Counter storage counter) internal {
        counter.value += 1;
    }
}

library BitMaps {
    struct BitMap {
        mapping(uint256 => uint256) words;
    }

    function get(BitMap storage bitmap, uint256 index) internal view returns (bool) {
        return bitmap.words[index >> 8] & (1 << (index & 0xff)) != 0;
    }

    function set(BitMap storage bitmap, uint256 index) internal {
        bitmap.words[index >> 8] |= 1 << (index & 0xff);
    }
}

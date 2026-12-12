from sqlalchemy import Column, String, Integer, Boolean, Float, ForeignKey, DateTime, Text, Numeric, Enum, UniqueConstraint, Index, JSON, LargeBinary, text
from sqlalchemy.orm import DeclarativeBase, relationship
from datetime import datetime  # noqa: F401  (mantenuto per eventuali type hints)
from time_utils import utc_now

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    name = Column(String)
    surname = Column(String)
    role = Column(Enum("admin", "user", "public", name="user_roles"), default="public")

    terms_accepted = Column(Boolean, default=False)
    terms_accepted_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    date_joined = Column(DateTime, default=utc_now)

    assigned_languages = relationship("Language", back_populates="assigned_user")


class PasswordResetToken(Base):

    __tablename__ = "password_reset_tokens"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    request_ip = Column(String(45), nullable=True)

    user = relationship("User")


class EditingSession(Base):
    
    __tablename__ = "editing_sessions"
    id = Column(Integer, primary_key=True)
    entity_type = Column(String(20), nullable=False)
    entity_id = Column(String(40), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    last_heartbeat = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)
    section = Column(String(60), nullable=True)
    typing_at = Column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint('entity_type', 'entity_id', 'user_id', name='uq_editing_session'),
        Index('ix_editing_session_entity', 'entity_type', 'entity_id'),
    )


class LegalDocument(Base):
    
    __tablename__ = "legal_documents"
    id = Column(Integer, primary_key=True)
    type = Column(
        Enum("terms_of_use", "privacy_notice", name="legal_document_type"),
        nullable=False,
    )
    version = Column(String(20), nullable=False)
    file_path = Column(String(500), nullable=False)
    sha256 = Column(String(64), nullable=False)
    published_at = Column(DateTime, default=utc_now, nullable=False)
    is_current = Column(Boolean, default=True, nullable=False)
    vexatious_clauses = Column(JSON, nullable=True)
    note = Column(Text, nullable=True)

    consents = relationship("Consent", back_populates="legal_document")

    __table_args__ = (
        UniqueConstraint("type", "version", name="uq_legal_documents_type_version"),
    )


class Consent(Base):
    
    __tablename__ = "consents"
    id = Column(Integer, primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )
    legal_document_id = Column(
        Integer, ForeignKey("legal_documents.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )
    accepted_at = Column(DateTime, default=utc_now, nullable=False)
    ip_address = Column(String(45), nullable=True)
    user_agent = Column(Text, nullable=True)
    method = Column(String(50), nullable=False)
    vexatious_clauses_approved = Column(Boolean, default=False, nullable=False)
    revoked_at = Column(DateTime, nullable=True)
    revocation_reason = Column(String(100), nullable=True)

    user = relationship("User")
    legal_document = relationship("LegalDocument", back_populates="consents")


# vecchi status lingua -> nuovi (per import Excel e restore)
LEGACY_LANGUAGE_STATUS_MAP = {
    "pending": "draft",
    "rejected": "draft",
    "waiting_for_approval": "submitted",
    "approved": "validated",
    "draft": "draft",
    "submitted": "submitted",
    "validated": "validated",
}


def normalize_language_status(raw) -> str:
    
    return LEGACY_LANGUAGE_STATUS_MAP.get((raw or "").strip().lower(), "draft")


def back_to_draft_if_validated(language) -> None:
    if language.status == "validated":
        language.status = "draft"


class Language(Base):
    __tablename__ = "languages"
    id = Column(String(10), primary_key=True)
    name_full = Column(String(255), nullable=False)
    position = Column(Integer, nullable=False)

    family = Column(String(255), default="")
    top_level_family = Column(String(255), default="")
    grp = Column(String(255), default="")
    top_family_id = Column(Integer, ForeignKey("top_families.id", ondelete="SET NULL"), nullable=True)
    family_id = Column(Integer, ForeignKey("families.id", ondelete="SET NULL"), nullable=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="SET NULL"), nullable=True)
    latitude = Column(Numeric(precision=10, scale=6), nullable=True)
    longitude = Column(Numeric(precision=11, scale=6), nullable=True)
    historical_language = Column(Boolean, default=False)

    isocode = Column(String(20), default="")
    glottocode = Column(String(20), default="")
    informant = Column(String(255), default="")
    supervisor = Column(String(255), default="")
    source = Column(Text, default="")
    location = Column(String(255), default="")

    assigned_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    status = Column(
        Enum("draft", "submitted", "validated", name="language_status"),
        nullable=False,
        default="draft",
        server_default="draft",
    )
    completion_override = Column(
        Enum("empty", "incomplete", "complete", name="language_completion"),
        nullable=True,
    )
    rejection_note = Column(Text, nullable=True)
    submitted_at = Column(DateTime, nullable=True)
    reviewed_at = Column(DateTime, nullable=True)

    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=True)

    assigned_user = relationship("User", back_populates="assigned_languages")
    answers = relationship(
        "Answer", back_populates="language",
        cascade="all, delete-orphan", passive_deletes=True,
    )
    aliases = relationship(
        "LanguageAlias", back_populates="language",
        cascade="all, delete-orphan", passive_deletes=True,
    )


class LanguageAlias(Base):
    
    __tablename__ = "language_aliases"
    id = Column(Integer, primary_key=True)
    language_id = Column(
        String(10),
        ForeignKey("languages.id", ondelete="CASCADE", onupdate="CASCADE"),
        nullable=False,
        index=True,
    )
    old_id = Column(String(10), nullable=False, unique=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    language = relationship("Language", back_populates="aliases")


class TopFamily(Base):
    __tablename__ = "top_families"
    id = Column(Integer, primary_key=True)
    name = Column(String(255), unique=True, nullable=False)
    position = Column(Integer, nullable=False, default=0)

    families = relationship("Family", back_populates="top_family")


class Family(Base):
    __tablename__ = "families"
    id = Column(Integer, primary_key=True)
    name = Column(String(255), unique=True, nullable=False)
    top_family_id = Column(Integer, ForeignKey("top_families.id", ondelete="SET NULL"), nullable=True)
    position = Column(Integer, nullable=False, default=0)

    top_family = relationship("TopFamily", back_populates="families")
    groups = relationship("Group", back_populates="family")


class Group(Base):
    __tablename__ = "groups"
    id = Column(Integer, primary_key=True)
    name = Column(String(255), unique=True, nullable=False)
    family_id = Column(Integer, ForeignKey("families.id", ondelete="SET NULL"), nullable=True)
    position = Column(Integer, nullable=False, default=0)

    family = relationship("Family", back_populates="groups")


class ParameterDef(Base):
    __tablename__ = "parameter_defs"
    id = Column(String(10), primary_key=True)
    name = Column(String(200), nullable=False)
    short_description = Column(Text, default="")
    long_description = Column(Text, default="")
    admin_remarks = Column(Text, default="", server_default="")
    implicational_condition = Column(String(255), nullable=True)
    description_of_the_implicational_condition = Column(Text, default="")
    is_active = Column(Boolean, default=True, nullable=False)
    position = Column(Integer, nullable=False)
    schema = Column(String(100), default="")
    param_type = Column(String(100), default="")
    level_of_comparison = Column(String(255), default="")
    # sezioni segnate "da completare" (es. ["long_description", "questions"]): pallino giallo nella lista
    needs_work = Column(JSON, nullable=False, default=list, server_default=text("'[]'"))

    # prima le domande normali, poi le stop; dentro ogni gruppo per nome
    questions = relationship(
        "Question", back_populates="parameter", cascade="all, delete-orphan",
        order_by=lambda: (Question.is_stop_question, Question.id),
    )
    change_logs = relationship("ParameterChangeLog", back_populates="parameter", cascade="all, delete-orphan")
    aliases = relationship("ParameterAlias", back_populates="parameter", cascade="all, delete-orphan")


class ParameterAlias(Base):
    
    __tablename__ = "parameter_aliases"
    id = Column(Integer, primary_key=True)
    parameter_id = Column(
        String(10),
        ForeignKey("parameter_defs.id", ondelete="CASCADE", onupdate="CASCADE"),
        nullable=False,
        index=True,
    )
    old_id = Column(String(10), nullable=False, unique=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    parameter = relationship("ParameterDef", back_populates="aliases")


class ParamSchema(Base):
    __tablename__ = "param_schemas"
    id = Column(Integer, primary_key=True, index=True)
    label = Column(String(100), unique=True, nullable=False)

class ParamType(Base):
    __tablename__ = "param_types"
    id = Column(Integer, primary_key=True, index=True)
    label = Column(String(100), unique=True, nullable=False)

class ParamLevelOfComparison(Base):
    __tablename__ = "param_levels_of_comparison"
    id = Column(Integer, primary_key=True, index=True)
    label = Column(String(100), unique=True, nullable=False)


class LanguageParameterStatus(Base):
    
    __tablename__ = "language_parameter_statuses"
    id = Column(Integer, primary_key=True)
    language_id = Column(String(10), ForeignKey("languages.id", onupdate="CASCADE", ondelete="CASCADE"), nullable=False)
    parameter_id = Column(String(10), ForeignKey("parameter_defs.id", onupdate="CASCADE"), nullable=False, index=True)
    admin_note = Column(Text, nullable=True)
    needs_review = Column(Boolean, nullable=False, default=False, server_default="false")

    __table_args__ = (UniqueConstraint('language_id', 'parameter_id', name='uq_lang_param_status'),)


class ModifiedQuestionMark(Base):
    __tablename__ = "modified_question_marks"
    id = Column(Integer, primary_key=True)
    language_id = Column(String(10), ForeignKey("languages.id", onupdate="CASCADE", ondelete="CASCADE"), nullable=False)
    question_id = Column(String(40), ForeignKey("questions.id", onupdate="CASCADE", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    __table_args__ = (UniqueConstraint('language_id', 'question_id', name='uq_modified_question_mark'),)


class UserParameterAssignment(Base):
    __tablename__ = "user_parameter_assignments"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    parameter_id = Column(String(10), ForeignKey("parameter_defs.id", onupdate="CASCADE", ondelete="CASCADE"), nullable=False, index=True)

    __table_args__ = (UniqueConstraint('user_id', 'parameter_id', name='uq_user_parameter_assignment'),)


class FavoriteLanguage(Base):
    __tablename__ = "favorite_languages"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    language_id = Column(String(10), ForeignKey("languages.id", onupdate="CASCADE", ondelete="CASCADE"), primary_key=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)


class FavoriteParameter(Base):
    __tablename__ = "favorite_parameters"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    parameter_id = Column(String(10), ForeignKey("parameter_defs.id", onupdate="CASCADE", ondelete="CASCADE"), primary_key=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)


class Question(Base):
    __tablename__ = "questions"
    id = Column(String(40), primary_key=True)
    parameter_id = Column(String(10), ForeignKey("parameter_defs.id", onupdate="CASCADE"), nullable=False)
    text = Column(Text, nullable=False)
    template_type = Column(String(100), default="")
    instruction = Column(Text, nullable=True)
    instruction_yes = Column(Text, nullable=True)
    instruction_no = Column(Text, nullable=True)
    example_yes = Column(Text, nullable=True)
    help_info = Column(Text, nullable=True)
    is_stop_question = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)

    parameter = relationship("ParameterDef", back_populates="questions")
    answers = relationship("Answer", back_populates="question")
    allowed_motivations = relationship("QuestionAllowedMotivation", back_populates="question", cascade="all, delete-orphan")
    aliases = relationship("QuestionAlias", back_populates="question", cascade="all, delete-orphan")


class QuestionAlias(Base):
    
    __tablename__ = "question_aliases"
    id = Column(Integer, primary_key=True)
    question_id = Column(
        String(40),
        ForeignKey("questions.id", ondelete="CASCADE", onupdate="CASCADE"),
        nullable=False,
        index=True,
    )
    old_id = Column(String(40), nullable=False, unique=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    question = relationship("Question", back_populates="aliases")

class Answer(Base):
    __tablename__ = "answers"
    id = Column(Integer, primary_key=True)
    language_id = Column(String(10), ForeignKey("languages.id", onupdate="CASCADE", ondelete="CASCADE"), nullable=False)
    question_id = Column(String(40), ForeignKey("questions.id", onupdate="CASCADE"), nullable=False, index=True)

    status = Column(Enum("pending", "waiting_for_approval", "approved", "rejected", name="answer_status"), default="pending")
    response_text = Column(Enum("yes", "no", "unsure", "missing", name="response_types"), nullable=True)
    comments = Column(Text, nullable=True)
    internal_variation = Column(Boolean, nullable=False, default=False, server_default="false")
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)

    language = relationship("Language", back_populates="answers")
    question = relationship("Question", back_populates="answers")
    examples = relationship("Example", back_populates="answer", cascade="all, delete-orphan")
    answer_motivations = relationship("AnswerMotivation", back_populates="answer", cascade="all, delete-orphan")

    __table_args__ = (UniqueConstraint('language_id', 'question_id', name='uq_answer_lang_q'),)

class Example(Base):
    __tablename__ = "examples"
    id = Column(Integer, primary_key=True)
    answer_id = Column(Integer, ForeignKey("answers.id", ondelete="CASCADE"), nullable=False, index=True)
    number = Column(String(10), default="")
    textarea = Column(Text, nullable=True)
    transliteration = Column(Text, nullable=True)
    gloss = Column(Text, nullable=True)
    translation = Column(Text, nullable=True)
    reference = Column(Text, nullable=True)
    is_test = Column(Boolean, nullable=False, default=False, server_default="false")

    answer = relationship("Answer", back_populates="examples")

class Motivation(Base):
    __tablename__ = "motivations"
    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), nullable=False)
    label = Column(Text, nullable=False)

class QuestionAllowedMotivation(Base):
    __tablename__ = "question_allowed_motivations"
    id = Column(Integer, primary_key=True, index=True)
    question_id = Column(String(40), ForeignKey("questions.id", ondelete="CASCADE", onupdate="CASCADE"), nullable=False)
    motivation_id = Column(Integer, ForeignKey("motivations.id", ondelete="CASCADE"), nullable=False)
    question = relationship("Question", back_populates="allowed_motivations")
    motivation = relationship("Motivation")

class AnswerMotivation(Base):
    __tablename__ = "answer_motivations"
    id = Column(Integer, primary_key=True, index=True)
    answer_id = Column(Integer, ForeignKey("answers.id", ondelete="CASCADE"), nullable=False, index=True)
    motivation_id = Column(Integer, ForeignKey("motivations.id", ondelete="CASCADE"), nullable=False)
    answer = relationship("Answer", back_populates="answer_motivations")
    motivation = relationship("Motivation")

class Glossary(Base):
    __tablename__ = "glossary"
    id = Column(Integer, primary_key=True, index=True)
    word = Column(String(255), unique=True, nullable=False)
    description = Column(Text, nullable=False)

class ParameterChangeLog(Base):
    __tablename__ = "parameter_change_logs"
    id = Column(Integer, primary_key=True)
    parameter_id = Column(String(10), ForeignKey("parameter_defs.id", onupdate="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    change_note = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utc_now)
    parameter = relationship("ParameterDef", back_populates="change_logs")
    user = relationship("User")

class LanguageParameter(Base):
    __tablename__ = "language_parameters"
    id = Column(Integer, primary_key=True)
    language_id = Column(String(10), ForeignKey("languages.id", onupdate="CASCADE", ondelete="CASCADE"))
    parameter_id = Column(String(10), ForeignKey("parameter_defs.id", onupdate="CASCADE"))
    value_orig = Column(Enum("+", "-", "0", "?", name="param_values_orig"), nullable=True)
    warning_orig = Column(Boolean, default=False)
    eval = relationship("LanguageParameterEval", back_populates="language_parameter", uselist=False, cascade="all, delete-orphan")

    __table_args__ = (UniqueConstraint('language_id', 'parameter_id', name='uq_language_parameter_lang_param'),)

class LanguageParameterEval(Base):
    __tablename__ = "language_parameter_evals"
    id = Column(Integer, primary_key=True)
    language_parameter_id = Column(Integer, ForeignKey("language_parameters.id", ondelete="CASCADE"), unique=True)
    value_eval = Column(Enum("+", "-", "0", "?", name="param_values_eval"), nullable=True)
    warning_eval = Column(Boolean, default=False)
    language_parameter = relationship("LanguageParameter", back_populates="eval")


class SiteContent(Base):
    __tablename__ = "site_contents"
    key = Column(String(50), primary_key=True)  # es. "instr_body"
    content = Column(Text, nullable=False)  # HTML dell'editor
    page = Column(String(100))
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)
    updated_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    updated_by = relationship("User")


class WhatsNewView(Base):
    
    __tablename__ = "whats_new_views"
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    seen_version = Column(DateTime, nullable=False)  # = whats_new.updated_at vista
    seen_at = Column(DateTime, default=utc_now, nullable=False)


class WhatsNewImage(Base):
    __tablename__ = "whats_new_images"
    id = Column(Integer, primary_key=True)
    data = Column(LargeBinary, nullable=False)
    mime_type = Column(String(20), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class Submission(Base):
    __tablename__ = "submissions"
    id = Column(Integer, primary_key=True, index=True)
    language_id = Column(String(10), ForeignKey("languages.id", ondelete="CASCADE", onupdate="CASCADE"), nullable=False)
    submitted_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    submitted_at = Column(DateTime, default=utc_now, index=True)
    note = Column(Text, default="")

    language = relationship("Language")
    submitted_by = relationship("User")
    answers = relationship("SubmissionAnswer", back_populates="submission", cascade="all, delete-orphan")
    params = relationship("SubmissionParam", back_populates="submission", cascade="all, delete-orphan")
    examples = relationship("SubmissionExample", back_populates="submission", cascade="all, delete-orphan")
    answer_motivations = relationship("SubmissionAnswerMotivation", back_populates="submission", cascade="all, delete-orphan")

class SubmissionAnswer(Base):
    __tablename__ = "submission_answers"
    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("submissions.id", ondelete="CASCADE"), nullable=False)

    question_code = Column(String(40), nullable=False)
    response_text = Column(String(50), nullable=True) # "yes", "no", ecc.
    comments = Column(Text, nullable=True)

    submission = relationship("Submission", back_populates="answers")

class SubmissionExample(Base):
    __tablename__ = "submission_examples"
    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("submissions.id", ondelete="CASCADE"), nullable=False)

    question_code = Column(String(40), nullable=False)
    textarea = Column(Text, nullable=True)
    transliteration = Column(Text, nullable=True)
    gloss = Column(Text, nullable=True)
    translation = Column(Text, nullable=True)
    reference = Column(Text, nullable=True)
    is_test = Column(Boolean, nullable=False, default=False, server_default="false")

    submission = relationship("Submission", back_populates="examples")

class SubmissionAnswerMotivation(Base):
    __tablename__ = "submission_answer_motivations"
    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("submissions.id", ondelete="CASCADE"), nullable=False)

    question_code = Column(String(40), nullable=False)
    motivation_code = Column(String(50), nullable=False)
    motivation_label = Column(Text, nullable=True)

    submission = relationship("Submission", back_populates="answer_motivations")

class SubmissionParam(Base):
    __tablename__ = "submission_params"
    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("submissions.id", ondelete="CASCADE"), nullable=False)

    parameter_id = Column(String(10), nullable=False)
    value_orig = Column(String(10), nullable=True)
    warning_orig = Column(Boolean, default=False)
    value_eval = Column(String(10), nullable=True)
    warning_eval = Column(Boolean, default=False)
    evaluated_at = Column(DateTime, default=utc_now)

    submission = relationship("Submission", back_populates="params")


class ParameterSubmission(Base):
    __tablename__ = "parameter_submissions"
    id = Column(Integer, primary_key=True, index=True)
    parameter_id = Column(String(10), nullable=False, index=True)
    parameter_name = Column(String(200), nullable=False, default="")
    submitted_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    submitted_at = Column(DateTime, default=utc_now, index=True)
    note = Column(Text, default="")

    short_description = Column(Text, default="")
    long_description = Column(Text, default="")
    implicational_condition = Column(String(255), nullable=True)
    description_of_the_implicational_condition = Column(Text, default="")
    is_active = Column(Boolean, default=True)
    position = Column(Integer, nullable=True)
    schema = Column(String(100), default="")
    param_type = Column(String(100), default="")
    level_of_comparison = Column(String(255), default="")

    submitted_by = relationship("User")
    # stesso ordine delle domande vere: prima le normali, poi le stop
    questions = relationship(
        "ParameterSubmissionQuestion",
        back_populates="submission",
        cascade="all, delete-orphan",
        order_by=lambda: (ParameterSubmissionQuestion.is_stop_question, ParameterSubmissionQuestion.question_code),
    )


class ParameterSubmissionQuestion(Base):
    __tablename__ = "parameter_submission_questions"
    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(
        Integer,
        ForeignKey("parameter_submissions.id", ondelete="CASCADE"),
        nullable=False,
    )
    question_code = Column(String(40), nullable=False)
    text = Column(Text, nullable=False, default="")
    template_type = Column(String(100), default="")
    instruction = Column(Text, nullable=True)
    instruction_yes = Column(Text, nullable=True)
    instruction_no = Column(Text, nullable=True)
    example_yes = Column(Text, nullable=True)
    help_info = Column(Text, nullable=True)
    is_stop_question = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)

    submission = relationship("ParameterSubmission", back_populates="questions")
    allowed_motivations = relationship(
        "ParameterSubmissionAllowedMotivation",
        back_populates="question",
        cascade="all, delete-orphan",
    )


class ParameterSubmissionAllowedMotivation(Base):
    __tablename__ = "parameter_submission_allowed_motivations"
    id = Column(Integer, primary_key=True, index=True)
    question_id = Column(
        Integer,
        ForeignKey("parameter_submission_questions.id", ondelete="CASCADE"),
        nullable=False,
    )
    motivation_code = Column(String(50), nullable=False)
    motivation_label = Column(Text, nullable=False, default="")

    question = relationship(
        "ParameterSubmissionQuestion", back_populates="allowed_motivations"
    )


class EntityVersion(Base):
    
    __tablename__ = "entity_versions"
    id = Column(Integer, primary_key=True)
    entity_type = Column(String(40), nullable=False, index=True)
    entity_id = Column(String(50), nullable=False, index=True)
    snapshot = Column(JSON, nullable=False)
    operation = Column(String(20), default="update", nullable=False)
    source = Column(String(40), default="manual", nullable=False)
    note = Column(Text, nullable=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False, index=True)

    user = relationship("User")

    __table_args__ = (
        Index("ix_entity_versions_lookup", "entity_type", "entity_id", "created_at"),
    )


class ArchivedQuestion(Base):
    __tablename__ = "archived_questions"
    id = Column(Integer, primary_key=True)
    original_question_id = Column(String(40), nullable=False, index=True)
    parameter_id = Column(String(10), nullable=False)
    parameter_name = Column(String(200), nullable=False, default="")
    text = Column(Text, nullable=False, default="")
    template_type = Column(String(100), default="")
    instruction = Column(Text, nullable=True)
    instruction_yes = Column(Text, nullable=True)
    instruction_no = Column(Text, nullable=True)
    example_yes = Column(Text, nullable=True)
    help_info = Column(Text, nullable=True)
    is_stop_question = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)

    archived_at = Column(DateTime, default=utc_now, nullable=False, index=True)
    archived_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    archive_note = Column(Text, default="")
    answers_count = Column(Integer, nullable=False, default=0)
    examples_count = Column(Integer, nullable=False, default=0)

    archived_by = relationship("User")
    allowed_motivations = relationship(
        "ArchivedQuestionMotivation",
        back_populates="archived_question",
        cascade="all, delete-orphan",
    )
    answers = relationship(
        "ArchivedAnswer",
        back_populates="archived_question",
        cascade="all, delete-orphan",
    )


class ArchivedQuestionMotivation(Base):
    __tablename__ = "archived_question_motivations"
    id = Column(Integer, primary_key=True)
    archived_question_id = Column(
        Integer,
        ForeignKey("archived_questions.id", ondelete="CASCADE"),
        nullable=False,
    )
    motivation_code = Column(String(50), nullable=False)
    motivation_label = Column(Text, nullable=False, default="")

    archived_question = relationship("ArchivedQuestion", back_populates="allowed_motivations")


class ArchivedAnswer(Base):
    __tablename__ = "archived_answers"
    id = Column(Integer, primary_key=True)
    archived_question_id = Column(
        Integer,
        ForeignKey("archived_questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    language_id = Column(String(10), nullable=False)
    language_name_full = Column(String(255), nullable=False, default="")
    status = Column(String(40), nullable=True)
    response_text = Column(String(10), nullable=True)
    comments = Column(Text, nullable=True)
    internal_variation = Column(Boolean, nullable=False, default=False, server_default="false")
    original_updated_at = Column(DateTime, nullable=True)

    archived_question = relationship("ArchivedQuestion", back_populates="answers")
    examples = relationship(
        "ArchivedExample",
        back_populates="archived_answer",
        cascade="all, delete-orphan",
    )
    answer_motivations = relationship(
        "ArchivedAnswerMotivation",
        back_populates="archived_answer",
        cascade="all, delete-orphan",
    )


class ArchivedExample(Base):
    __tablename__ = "archived_examples"
    id = Column(Integer, primary_key=True)
    archived_answer_id = Column(
        Integer,
        ForeignKey("archived_answers.id", ondelete="CASCADE"),
        nullable=False,
    )
    number = Column(String(10), default="")
    textarea = Column(Text, nullable=True)
    transliteration = Column(Text, nullable=True)
    gloss = Column(Text, nullable=True)
    translation = Column(Text, nullable=True)
    reference = Column(Text, nullable=True)

    archived_answer = relationship("ArchivedAnswer", back_populates="examples")


class ArchivedAnswerMotivation(Base):
    __tablename__ = "archived_answer_motivations"
    id = Column(Integer, primary_key=True)
    archived_answer_id = Column(
        Integer,
        ForeignKey("archived_answers.id", ondelete="CASCADE"),
        nullable=False,
    )
    motivation_code = Column(String(50), nullable=False)
    motivation_label = Column(Text, nullable=False, default="")

    archived_answer = relationship("ArchivedAnswer", back_populates="answer_motivations")
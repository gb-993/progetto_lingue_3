"""segni "question modificata" per lingua (badge ✎ sulla singola domanda)

Accanto al flag needs_review del parametro si ricorda QUALE question è
cambiata. Le righe spariscono al salvataggio del blocco; rinomina e
cancellazione della question le seguono in cascata. Parte vuota: i ✎ già
accesi restano sul parametro, senza domanda indicata.

Revision ID: b4d8f2a6c913
Revises: a7c9e1f3b524
Create Date: 2026-11-19 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b4d8f2a6c913'
down_revision: Union[str, Sequence[str], None] = 'a7c9e1f3b524'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'modified_question_marks',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('language_id', sa.String(length=10), nullable=False),
        sa.Column('question_id', sa.String(length=40), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['language_id'], ['languages.id'], onupdate='CASCADE', ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['question_id'], ['questions.id'], onupdate='CASCADE', ondelete='CASCADE'),
        sa.UniqueConstraint('language_id', 'question_id', name='uq_modified_question_mark'),
    )
    op.create_index(
        op.f('ix_modified_question_marks_question_id'), 'modified_question_marks', ['question_id'],
    )


def downgrade() -> None:
    op.drop_index(op.f('ix_modified_question_marks_question_id'), table_name='modified_question_marks')
    op.drop_table('modified_question_marks')
